import { CLOSE_CODES, JOIN_ERRORS } from '@black-market/shared';
import type { ActionError, ClientMessage, GameAction, JoinOptions, ServerMessage } from '@black-market/shared';
import type { ClientState, GameClient } from '../contract.ts';
import type { Link, OpenLink } from './link.ts';
import { claimSeat, forgetSeat, releaseSeat, savedSeat, saveSeat } from './seats.ts';
import type { SavedSeat } from './seats.ts';

const EMPTY: ClientState = {
  connection: 'idle', problem: null, roomCode: null, you: null, hostId: null, seats: [], started: false,
  view: null, phaseEndsAt: null, chat: [], muted: [], notices: [],
};

const RETRY_MS = [300, 1_000, 2_000, 4_000, 5_000];
/** Slightly longer than the server keeps an empty room. */
const GIVE_UP_MS = 200_000;
const ACTION_TIMEOUT_MS = 8_000;
const ROOM_NOT_FOUND = 522;
const SERVER_SHUTDOWN = 4001;
/** Too many requests, or no space for another room. Worth retrying later, so not final for a rejoin. */
const BUSY = [429, 503];

const CLOSED_BECAUSE: Record<number, string> = {
  [CLOSE_CODES.replaced]: 'You opened this game somewhere else, so this window was disconnected.',
  [CLOSE_CODES.removed]: 'The host removed you from this room.',
  [CLOSE_CODES.left]: 'You left the room.',
  [CLOSE_CODES.roomClosed]: 'This room has closed.',
  [SERVER_SHUTDOWN]: 'The game server restarted, so this room is gone. Create a new room to play again.',
};

const codeOf = (e: unknown) =>
  typeof e === 'object' && e !== null && 'code' in e && typeof e.code === 'number' ? e.code : null;

/** Null means the server could not be reached, so trying again may work. */
function finalReason(e: unknown): string | null {
  const code = codeOf(e);
  if (code === ROOM_NOT_FOUND) return 'That room does not exist or has closed. Check the code, or create a new room.';
  if (code !== null && (Object.values(JOIN_ERRORS) as number[]).includes(code)) {
    return e instanceof Error && e.message ? e.message : 'You cannot join this room.';
  }
  return null;
}

const normaliseCode = (code: string) => code.trim().toUpperCase();

export class NetClient implements GameClient {
  #open: OpenLink;
  #onRoom: (code: string | null) => void;
  #state = EMPTY;
  #listeners = new Set<() => void>();
  #link: Link | null = null;
  #seat: SavedSeat | null = null;
  #nickname = '';
  /** Goes up whenever the current connection is abandoned, so late events from it are ignored. */
  #era = 0;
  #nextRequest = 1;
  #waiting = new Map<number, (error: ActionError | null) => void>();
  #nextNotice = 1;
  #wake: (() => void) | null = null;

  /** `onRoom` keeps the address bar in step with the room. */
  constructor(open: OpenLink, onRoom: (code: string | null) => void = () => {}) {
    this.#open = open;
    this.#onRoom = onRoom;
  }

  getState = () => this.#state;
  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  };
  #set(patch: Partial<ClientState>) {
    this.#state = { ...this.#state, ...patch };
    for (const listener of this.#listeners) listener();
  }

  createRoom = (nickname: string) => this.#enter(null, nickname, null);
  joinRoom = (code: string, nickname: string) => this.#enter(normaliseCode(code), nickname, null);

  /** Takes back a seat saved by this browser. Does nothing if there is none, or another tab is using it. */
  resume = async (rawCode: string): Promise<void> => {
    const code = normaliseCode(rawCode);
    const seat = savedSeat(code);
    if (!seat) return;
    this.#set({ connection: 'connecting' });
    const mine = await claimSeat(seat.seatToken);
    if (!mine) return this.#set({ connection: 'idle' });
    await this.#enter(code, seat.nickname, seat).catch(() => {});
  };

  /** Retries straight away, for when the device comes back online or the tab is reopened. */
  retryNow = () => this.#wake?.();

  async #enter(code: string | null, nickname: string, seat: SavedSeat | null) {
    this.#abandon();
    const era = this.#era;
    this.#nickname = nickname.trim();
    this.#seat = seat;
    this.#set({ ...EMPTY, connection: 'connecting', roomCode: code });
    try {
      await this.#connect(code, era);
    } catch (e) {
      if (era !== this.#era) return;
      const reason = finalReason(e);
      if (reason === null && seat) return void this.#reconnect(era);
      if (seat && code) this.#dropSeat(code);
      const busy = BUSY.includes(codeOf(e) ?? 0) && e instanceof Error ? e.message : null;
      const problem = reason ?? busy ?? 'Could not reach the game server. Check your connection and try again.';
      this.#set({ ...EMPTY, problem });
      throw new Error(problem);
    }
  }

  async #connect(code: string | null, era: number) {
    const options: JoinOptions = {
      nickname: this.#nickname,
      ...(this.#seat && { seatToken: this.#seat.seatToken }),
    };
    const link = await this.#open(code, options, {
      onMessage: (m) => { if (era === this.#era) this.#receive(m); },
      onClose: (closeCode, reason) => { if (era === this.#era) this.#closed(closeCode, reason, era); },
    });
    if (era !== this.#era) return link.close();
    this.#link = link;
    this.#set({ connection: 'online', problem: null });
  }

  #closed(code: number, reason: string | undefined, era: number) {
    this.#link = null;
    this.#failWaiting();
    const why = CLOSED_BECAUSE[code];
    const { roomCode } = this.#state;
    if (why || !this.#seat || !roomCode) {
      // A replaced window must keep the token: the newer window is still using it.
      if (roomCode && code !== CLOSE_CODES.replaced) this.#dropSeat(roomCode);
      else if (this.#seat) releaseSeat(this.#seat.seatToken);
      this.#era++;
      this.#set({ connection: 'closed', problem: why ?? reason ?? 'The connection was lost.', phaseEndsAt: null });
      return;
    }
    void this.#reconnect(era);
  }

  async #reconnect(era: number) {
    this.#set({ connection: 'reconnecting' });
    const code = this.#state.roomCode!;
    const deadline = Date.now() + GIVE_UP_MS;
    for (let attempt = 0; Date.now() < deadline; attempt++) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]);
        this.#wake = () => { clearTimeout(timer); resolve(); };
      });
      this.#wake = null;
      if (era !== this.#era) return;
      try {
        return await this.#connect(code, era);
      } catch (e) {
        if (era !== this.#era) return;
        const reason = finalReason(e);
        if (reason) return this.#end(code, reason);
      }
    }
    if (era === this.#era) this.#end(code, 'Could not reconnect to the game.');
  }

  #end(code: string, problem: string) {
    this.#dropSeat(code);
    this.#era++;
    this.#set({ connection: 'closed', problem, phaseEndsAt: null });
  }

  #dropSeat(code: string) {
    forgetSeat(code);
    if (this.#seat) releaseSeat(this.#seat.seatToken);
    this.#seat = null;
  }

  #receive(m: ServerMessage) {
    switch (m.type) {
      case 'seated':
        this.#seat = { nickname: this.#nickname, seatToken: m.seatToken };
        saveSeat(m.roomCode, this.#seat);
        void claimSeat(m.seatToken);
        this.#onRoom(m.roomCode);
        return this.#set({ you: m.playerId, roomCode: m.roomCode });
      case 'room':
        return this.#set({
          hostId: m.hostId, seats: m.seats, started: m.started,
          ...(!m.started && { view: null, phaseEndsAt: null }),
        });
      case 'view':
        return this.#set({
          view: m.view,
          phaseEndsAt: m.phaseEndsAt === null ? null : m.phaseEndsAt - m.serverNow + Date.now(),
        });
      case 'actionResult':
        this.#waiting.get(m.requestId)?.(m.error);
        return;
      case 'chat':
        return this.#set({ chat: [...this.#state.chat, m.message] });
      case 'chatHistory':
        return this.#set({ chat: m.messages, muted: m.muted });
      case 'notice':
        return this.#set({
          notices: [...this.#state.notices.slice(-19), { id: this.#nextNotice++, text: m.message }],
        });
    }
  }

  act = (action: GameAction) =>
    new Promise<ActionError | null>((resolve) => {
      const offline: ActionError = { code: 'not_allowed', message: 'You are offline. Try again once you reconnect.' };
      if (!this.#link) return resolve(offline);
      const requestId = this.#nextRequest++;
      const finish = (error: ActionError | null) => {
        clearTimeout(timer);
        this.#waiting.delete(requestId);
        resolve(error);
      };
      const timer = setTimeout(
        () => finish({ code: 'not_allowed', message: 'The server did not answer. Check the game before trying again.' }),
        ACTION_TIMEOUT_MS,
      );
      this.#waiting.set(requestId, finish);
      this.#link.send({ type: 'action', requestId, action });
    });

  #failWaiting() {
    for (const finish of [...this.#waiting.values()]) {
      finish({ code: 'not_allowed', message: 'The connection dropped. Check the game before trying again.' });
    }
  }

  send = (message: Exclude<ClientMessage, { type: 'action' }>) => this.#link?.send(message);

  leave = () => {
    const { roomCode } = this.#state;
    this.send({ type: 'leave' });
    if (roomCode) this.#dropSeat(roomCode);
    // Give the message a moment to go out before the socket closes.
    const link = this.#link;
    this.#link = null;
    if (link) setTimeout(() => link.close(), 200);
    this.#abandon();
    this.#onRoom(null);
    this.#set(EMPTY);
  };

  #abandon() {
    this.#era++;
    this.#failWaiting();
    this.#link?.close();
    this.#link = null;
    this.#wake?.();
  }
}
