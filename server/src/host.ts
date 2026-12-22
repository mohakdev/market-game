import { advancePhase, applyAction, createGame, everyoneReady, viewFor } from '@black-market/rules';
import type { ActionResult, Rng } from '@black-market/rules';
import {
  BALANCE, CLOSE_CODES, CRATE_OPEN_MS, ClientMessageSchema, JOIN_ERRORS, LIMITS, PHASE_SECONDS,
} from '@black-market/shared';
import type {
  ActionError, ClientMessage, DealTerm, GameAction, GameState, JoinOptions, PlayerId, SeatInfo, ServerMessage,
} from '@black-market/shared';
import { BotBrain } from './botBrain.ts';
import type { StepKind } from './botBrain.ts';
import { Chat } from './chat.ts';
import { cleanText, uniqueName } from './text.ts';

const BOT_NAMES = ['Barnacle', 'Mistral', 'Pepper', 'Quill', 'Saffron', 'Tides', 'Umber', 'Wick'];

/** No phase ends by readiness sooner than this after it began. */
const MIN_PHASE_MS = 1_500;
/** Pause between the last person readying up and the phase ending. */
const READY_PAUSE_MS = 600;
/** Longer in Deals, so a bot can still answer an offer made at the last moment. */
const READY_PAUSE_DEALS_MS = 2_500;

/** A Ready this soon after a phase began was almost certainly meant for the one before. */
const LATE_READY_MS = 300;

export type Cancel = () => void;

/** Everything the host needs from the outside world. */
export interface HostPorts {
  now(): number;
  after(ms: number, run: () => void): Cancel;
  random: Rng;
  newToken(): string;
  send(to: PlayerId, message: ServerMessage): void;
  /** Hang up on a player. The host already treats them as disconnected. */
  close(player: PlayerId, code: number, reason: string): void;
  /** The room is no longer needed, or can no longer run. */
  shutDown(why: 'empty' | 'error'): void;
  logError(where: string, error: unknown): void;
}

export interface HostOptions {
  roomCode: string;
  /** Multiplies phase lengths, bot delays and animation pauses. */
  timeScale?: number;
  botTakeoverMs?: number;
  /** How long a room survives with nobody connected. */
  emptyRoomMs?: number;
  /** The same, before anyone has ever connected. */
  neverJoinedMs?: number;
}

interface Seat {
  id: PlayerId;
  name: string;
  /** Null for bots. */
  token: string | null;
  control: SeatInfo['control'];
  connected: boolean;
  /** They chose to leave, rather than losing their connection. */
  left: boolean;
  brain: BotBrain | null;
  pending: { kind: StepKind; cancel: Cancel } | null;
  graceTimer: Cancel | null;
  /** The last view sent, so nothing is sent when nothing they can see has changed. */
  lastView: string;
}

export type JoinResult = { ok: true; playerId: PlayerId } | { ok: false; code: number; message: string };

const oops = (code: ActionError['code'], message: string): ActionError => ({ code, message });

/** One room: seats, lobby, phase clock, bots and chat. Knows nothing about sockets. */
export class GameHost {
  private ports: HostPorts;
  private options: Required<HostOptions>;
  private seats: Seat[] = [];
  private hostId: PlayerId = '';
  private nextSeat = 1;
  private chat = new Chat();
  private state: GameState | null = null;

  private phaseStartedAt = 0;
  private phaseEndsAt: number | null = null;
  private readySince: number | null = null;
  private lastOpenedAt = -Infinity;
  private phaseTimer: Cancel | null = null;
  private emptyTimer: Cancel | null = null;
  private timers = new Set<Cancel>();
  private disposed = false;

  constructor(ports: HostPorts, options: HostOptions) {
    this.ports = ports;
    this.options = {
      timeScale: 1, botTakeoverMs: LIMITS.botTakeoverMs, emptyRoomMs: 180_000, neverJoinedMs: 20_000, ...options,
    };
    this.waitWhileEmpty(this.options.neverJoinedMs);
  }

  // -------------------------------------------------------------- connections

  /** Finds or creates a seat. Call `connect` once messages can reach the player. */
  join({ nickname, seatToken }: JoinOptions): JoinResult {
    const mine = seatToken && this.seats.find((s) => s.token === seatToken);
    if (mine) return { ok: true, playerId: mine.id };
    if (this.state) return { ok: false, code: JOIN_ERRORS.started, message: 'That game has already started.' };
    if (this.seats.length >= BALANCE.maxPlayers) return { ok: false, code: JOIN_ERRORS.full, message: 'That room is full.' };
    return { ok: true, playerId: this.addSeat(nickname, this.ports.newToken()).id };
  }

  connect(id: PlayerId) {
    const seat = this.seat(id);
    if (!seat || !seat.token) return;
    this.cancel(seat.graceTimer);
    seat.graceTimer = null;
    this.cancel(this.emptyTimer);
    this.emptyTimer = null;
    seat.connected = true;
    seat.left = false;
    if (seat.control === 'standIn') {
      this.stopBot(seat);
      seat.control = 'human';
      // The stand-in may have readied up for them. Give them the choice back.
      if (this.state?.ready.includes(id)) this.apply(id, { type: 'setReady', ready: false });
    }
    this.settleHost();
    seat.lastView = '';
    this.ports.send(id, { type: 'seated', playerId: id, seatToken: seat.token, roomCode: this.options.roomCode });
    this.sendRoom();
    this.sync();
    this.sendHistory(id);
  }

  /** The connection dropped. The seat waits for them. */
  disconnect(id: PlayerId) {
    const seat = this.seat(id);
    if (!seat?.connected) return;
    seat.connected = false;
    this.startGrace(seat);
    this.waitWhileEmpty(this.options.emptyRoomMs);
    this.sendRoom();
  }

  dispose() {
    this.disposed = true;
    for (const cancel of this.timers) cancel();
    this.timers.clear();
  }

  // -------------------------------------------------------------- messages

  /** Handles anything a client sends, however malformed. */
  receive(from: PlayerId, raw: unknown) {
    const seat = this.seat(from);
    if (this.disposed || !seat?.connected) return;
    const parsed = ClientMessageSchema.safeParse(raw);
    if (parsed.success) {
      this.handle(seat, parsed.data);
      return;
    }
    // Answer a malformed action by its id, or the button that sent it would wait for ever.
    const loose = raw as { type?: unknown; requestId?: unknown } | null | undefined;
    if (loose?.type === 'action' && Number.isSafeInteger(loose.requestId)) {
      this.ports.send(from, {
        type: 'actionResult', requestId: loose.requestId as number, error: oops('invalid', 'That is not a valid move.'),
      });
    } else {
      this.notice(from, 'That did not work. Check it and try again.');
    }
  }

  private handle(seat: Seat, message: ClientMessage) {
    switch (message.type) {
      case 'action': {
        const error = this.act(seat.id, message.action);
        this.sync();
        this.ports.send(seat.id, { type: 'actionResult', requestId: message.requestId, error });
        return;
      }
      case 'chat': {
        const result = this.chat.post(seat.id, message.to, message.text, this.ports.now());
        if ('problem' in result) return this.notice(seat.id, result.problem);
        for (const { to, message: m } of result.deliveries) this.sendIfConnected(to, { type: 'chat', message: m });
        return;
      }
      case 'mute':
        if (this.chat.setMuted(seat.id, message.playerId, message.muted)) this.sendHistory(seat.id);
        else this.notice(seat.id, 'You cannot mute that player.');
        return;
      case 'addBot':
        if (!this.mayRunLobby(seat)) return;
        if (this.seats.length >= BALANCE.maxPlayers) return this.notice(seat.id, 'The room is full.');
        this.addSeat(this.botName(), null);
        this.sendRoom();
        return;
      case 'removeSeat': {
        if (!this.mayRunLobby(seat)) return;
        const target = this.seat(message.playerId);
        if (!target || target === seat) return this.notice(seat.id, 'You cannot remove that player.');
        const wasConnected = target.connected;
        if (wasConnected) this.notice(target.id, 'The host removed you from the room.');
        this.removeSeat(target);
        if (wasConnected) this.ports.close(target.id, CLOSE_CODES.removed, 'Removed by the host');
        this.sendRoom();
        return;
      }
      case 'startGame':
        if (!this.mayRunLobby(seat)) return;
        if (this.seats.length < BALANCE.minPlayers) {
          return this.notice(seat.id, `You need at least ${BALANCE.minPlayers} players. Add bots to fill the seats.`);
        }
        this.startGame();
        return;
      case 'playAgain':
        if (seat.id !== this.hostId) return this.notice(seat.id, 'Only the host can do that.');
        if (this.state?.phase !== 'finished') return this.notice(seat.id, 'The game is not over yet.');
        this.backToLobby();
        return;
      case 'leave':
        this.leave(seat);
        return;
    }
  }

  private mayRunLobby(seat: Seat): boolean {
    if (this.state) this.notice(seat.id, 'The game has already started.');
    else if (seat.id !== this.hostId) this.notice(seat.id, 'Only the host can do that.');
    else return true;
    return false;
  }

  // -------------------------------------------------------------- seats

  private seat(id: PlayerId) {
    return this.seats.find((s) => s.id === id);
  }

  private addSeat(name: string, token: string | null): Seat {
    const seat: Seat = {
      // Ids are never reused, so an old mute or message cannot attach to someone new.
      id: `p${this.nextSeat++}`,
      name: uniqueName(name, this.seats.map((s) => s.name)),
      token, control: token ? 'human' : 'bot', connected: false, left: false,
      brain: null, pending: null, graceTimer: null, lastView: '',
    };
    this.seats.push(seat);
    this.chat.join(seat.id);
    // Covers a person whose connection fails before it is ready.
    if (token) this.startGrace(seat);
    return seat;
  }

  private removeSeat(seat: Seat) {
    this.stopBot(seat);
    this.cancel(seat.graceTimer);
    seat.connected = false;
    this.seats = this.seats.filter((s) => s !== seat);
    this.chat.leave(seat.id);
    this.settleHost();
    this.waitWhileEmpty(this.options.emptyRoomMs);
  }

  private botName() {
    const taken = this.seats.map((s) => s.name);
    const free = BOT_NAMES.filter((n) => !taken.includes(n));
    return free[Math.floor(this.ports.random() * free.length)] ?? 'Bot';
  }

  private leave(seat: Seat) {
    if (this.state) {
      seat.connected = false;
      seat.left = true;
      this.standIn(seat);
      this.waitWhileEmpty(this.options.emptyRoomMs);
    } else {
      this.removeSeat(seat);
    }
    this.ports.close(seat.id, CLOSE_CODES.left, 'You left the room');
    this.sendRoom();
    this.sync();
  }

  private startGrace(seat: Seat) {
    this.cancel(seat.graceTimer);
    seat.graceTimer = this.after(this.options.botTakeoverMs, () => {
      seat.graceTimer = null;
      if (this.state) this.standIn(seat);
      else this.removeSeat(seat);
      this.sendRoom();
      this.sync();
    });
  }

  private standIn(seat: Seat) {
    this.cancel(seat.graceTimer);
    seat.graceTimer = null;
    seat.control = 'standIn';
    seat.brain = new BotBrain(true, this.ports.random);
    this.settleHost();
  }

  private stopBot(seat: Seat) {
    this.cancel(seat.pending?.cancel ?? null);
    seat.pending = null;
    seat.brain = null;
  }

  /** The host is always a person who is here, unless nobody is. */
  private settleHost() {
    const current = this.seat(this.hostId);
    if (current?.control === 'human') return;
    const next = this.seats.find((s) => s.control === 'human' && s.connected);
    if (next) this.hostId = next.id;
    else if (!current) this.hostId = this.seats.find((s) => s.control === 'human')?.id ?? this.seats[0]?.id ?? '';
  }

  private waitWhileEmpty(ms: number) {
    if (this.seats.some((s) => s.connected) || this.emptyTimer) return;
    this.emptyTimer = this.after(ms, () => this.ports.shutDown('empty'));
  }

  // -------------------------------------------------------------- game

  private startGame() {
    this.state = createGame({
      players: this.seats.map((s) => ({ id: s.id, name: s.name })),
      seed: Math.floor(this.ports.random() * 2 ** 32),
    });
    for (const seat of this.seats) {
      if (seat.control === 'bot') seat.brain = new BotBrain(false, this.ports.random);
    }
    this.beginPhase();
    this.sendRoom();
    this.sync();
  }

  private backToLobby() {
    this.state = null;
    this.cancel(this.phaseTimer);
    this.phaseTimer = null;
    this.phaseEndsAt = null;
    for (const seat of this.seats) {
      this.stopBot(seat);
      seat.lastView = '';
      if (seat.control === 'standIn') seat.control = 'human';
    }
    for (const seat of this.seats.filter((s) => s.left)) this.removeSeat(seat);
    for (const seat of this.seats) if (seat.token && !seat.connected) this.startGrace(seat);
    this.sendRoom();
  }

  /** One player's move. Refuses anything that arrives after the clock ran out. */
  private act(id: PlayerId, action: GameAction): ActionError | null {
    if (!this.state) return oops('wrong_phase', 'The game has not started.');
    // The timer callback may be waiting behind this message. The deadline wins.
    if (this.phaseEndsAt !== null && this.ports.now() >= this.phaseEndsAt) this.advance();
    if (
      action.type === 'setReady' && action.ready &&
      this.ports.now() - this.phaseStartedAt < LATE_READY_MS * this.options.timeScale
    ) {
      return oops('wrong_phase', 'A new phase has just begun.');
    }
    const clean = cleanAction(action);
    if (!clean) return oops('invalid', 'Write something in the promise first.');
    const result = this.apply(id, clean);
    return result.ok ? null : result.error;
  }

  private apply(id: PlayerId, action: GameAction): ActionResult {
    const result = applyAction(this.state!, id, action);
    if (result.ok) {
      this.state = result.state;
      if (action.type === 'inspectCrate') this.lastOpenedAt = this.ports.now();
    }
    return result;
  }

  private advance() {
    this.state = advancePhase(this.state!);
    this.beginPhase();
  }

  private beginPhase() {
    const { phase } = this.state!;
    this.phaseStartedAt = this.ports.now();
    this.phaseEndsAt = phase === 'finished' ? null : this.phaseStartedAt + PHASE_SECONDS[phase] * 1_000 * this.options.timeScale;
    this.readySince = null;
  }

  /** When the phase should end as things stand. Never later than the public deadline. */
  private phaseTarget(): number {
    const state = this.state!;
    if (!everyoneReady(state)) {
      this.readySince = null;
      return this.phaseEndsAt!;
    }
    this.readySince ??= this.ports.now();
    const scale = this.options.timeScale;
    const pause = state.phase === 'deals' ? READY_PAUSE_DEALS_MS : READY_PAUSE_MS;
    return Math.min(this.phaseEndsAt!, Math.max(
      this.phaseStartedAt + MIN_PHASE_MS * scale,
      this.readySince + pause * scale,
      this.lastOpenedAt + CRATE_OPEN_MS * scale,
    ));
  }

  /** There is only ever one phase timer, replaced on every change, so a phase cannot end twice. */
  private armPhaseTimer() {
    this.cancel(this.phaseTimer);
    this.phaseTimer = null;
    if (!this.state || this.phaseEndsAt === null) return;
    this.phaseTimer = this.after(Math.max(0, this.phaseTarget() - this.ports.now()), () => {
      this.phaseTimer = null;
      if (this.ports.now() >= this.phaseTarget()) this.advance();
      this.sync();
    });
  }

  private driveBots() {
    for (const seat of this.seats) {
      if (!seat.brain || !this.state) continue;
      const step = seat.brain.next(viewFor(this.state, seat.id));
      if (step && step.kind === seat.pending?.kind) continue;
      this.cancel(seat.pending?.cancel ?? null);
      seat.pending = null;
      if (!step) continue;
      const left = (this.phaseEndsAt ?? Infinity) - this.ports.now();
      const delay = Math.min(step.delayMs * this.options.timeScale, left * 0.6);
      const cancel = this.after(delay, () => {
        seat.pending = null;
        if (this.state && seat.brain) {
          seat.brain.perform(step.kind, viewFor(this.state, seat.id), (action) => this.apply(seat.id, action).ok);
        }
        this.sync();
      });
      seat.pending = { kind: step.kind, cancel };
    }
  }

  // -------------------------------------------------------------- sending

  /** Call after any change: tells players, wakes bots and resets the clock. */
  private sync() {
    if (this.disposed || !this.state) return;
    for (const seat of this.seats) {
      if (!seat.connected) continue;
      const view = viewFor(this.state, seat.id);
      const { phaseEndsAt } = this;
      const key = JSON.stringify([view, phaseEndsAt]);
      // Silence matters: an extra message would hint that someone just did something in secret.
      if (key === seat.lastView) continue;
      seat.lastView = key;
      this.ports.send(seat.id, { type: 'view', view, phaseEndsAt, serverNow: this.ports.now() });
    }
    this.driveBots();
    this.armPhaseTimer();
  }

  private sendRoom() {
    const message: ServerMessage = {
      type: 'room',
      hostId: this.hostId,
      started: this.state !== null,
      seats: this.seats.map((s) => ({ playerId: s.id, name: s.name, control: s.control, connected: s.connected })),
    };
    for (const seat of this.seats) this.sendIfConnected(seat.id, message);
  }

  private sendHistory(id: PlayerId) {
    this.ports.send(id, { type: 'chatHistory', ...this.chat.historyFor(id) });
  }

  private sendIfConnected(id: PlayerId, message: ServerMessage) {
    if (this.seat(id)?.connected) this.ports.send(id, message);
  }

  private notice(id: PlayerId, message: string) {
    this.sendIfConnected(id, { type: 'notice', message });
  }

  // -------------------------------------------------------------- timers

  private after(ms: number, run: () => void): Cancel {
    const stop = this.ports.after(ms, () => {
      this.timers.delete(cancel);
      if (this.disposed) return;
      try {
        run();
      } catch (error) {
        // The clock drives the game, so a room whose timer fails cannot carry on. Others can.
        this.ports.logError('timer', error);
        this.ports.shutDown('error');
      }
    });
    const cancel = () => {
      stop();
      this.timers.delete(cancel);
    };
    this.timers.add(cancel);
    return cancel;
  }

  private cancel(timer: Cancel | null) {
    timer?.();
  }
}

/** Cleans written promises. Null if one has nothing visible in it. */
function cleanAction(action: GameAction): GameAction | null {
  if (action.type !== 'offerDeal' && action.type !== 'counterDeal') return action;
  const terms: DealTerm[] = [];
  for (const term of action.terms) {
    if (term.kind !== 'handshake' || term.promise.type !== 'freeText') {
      terms.push(term);
      continue;
    }
    const text = cleanText(term.promise.text);
    if (text === '') return null;
    terms.push({ ...term, promise: { type: 'freeText', text } });
  }
  return { ...action, terms };
}
