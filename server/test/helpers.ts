import { makeRng } from '@black-market/rules';
import type {
  ActionError, ClientMessage, GameAction, GameState, GameView, PlayerId, ServerMessage,
} from '@black-market/shared';
import { GameHost } from '../src/host.ts';
import type { HostOptions } from '../src/host.ts';

/** Time that only moves when a test says so. */
export class FakeClock {
  time = 1_000_000;
  private queue: { at: number; seq: number; run: () => void }[] = [];
  private seq = 0;

  after = (ms: number, run: () => void) => {
    const entry = { at: this.time + Math.max(0, ms), seq: this.seq++, run };
    this.queue.push(entry);
    return () => { this.queue = this.queue.filter((e) => e !== entry); };
  };

  advance(ms: number) {
    const end = this.time + ms;
    for (let i = 0; ; i++) {
      if (i > 100_000) throw new Error('Timers never settle');
      const next = this.queue.filter((e) => e.at <= end).sort((a, b) => a.at - b.at || a.seq - b.seq)[0];
      if (!next) break;
      this.queue = this.queue.filter((e) => e !== next);
      this.time = Math.max(this.time, next.at);
      next.run();
    }
    this.time = end;
  }

  /** Moves time without running timers, as when a message beats a due timer to the event loop. */
  stall(ms: number) { this.time += ms; }
  get pending() { return this.queue.length; }
}

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

export class Harness {
  clock = new FakeClock();
  sent: { to: PlayerId; message: ServerMessage }[] = [];
  closed: { id: PlayerId; code: number }[] = [];
  shutDown: string | null = null;
  errors: unknown[] = [];
  /** Sees each message at the moment it is sent, while server truth still matches it. */
  onSend: ((to: PlayerId, message: ServerMessage) => void) | null = null;
  host: GameHost;
  private tokens = 0;
  private requests = 0;

  constructor(options: Partial<HostOptions> = {}, seed = 1) {
    this.host = new GameHost({
      now: () => this.clock.time,
      after: this.clock.after,
      random: makeRng(seed),
      newToken: () => `secret-token-${String(++this.tokens).padStart(8, '0')}`,
      // A copy, as a socket would make, so later changes cannot rewrite history.
      send: (to, message) => {
        this.sent.push({ to, message: structuredClone(message) });
        this.onSend?.(to, message);
      },
      close: (id, code) => { this.closed.push({ id, code }); },
      shutDown: (why) => { this.shutDown = why; this.host.dispose(); },
      logError: (_where, error) => { this.errors.push(error); },
    }, { roomCode: 'TEST', ...options });
  }

  /** Server truth, for assertions only. */
  get state(): GameState { return (this.host as unknown as { state: GameState }).state; }
  get phase() { return this.state.phase; }
  coins(id: PlayerId) { return this.state.players.find((p) => p.id === id)!.coins; }

  enter(nickname: string, seatToken?: string): PlayerId {
    const result = this.host.join({ nickname, seatToken });
    if (!result.ok) throw new Error(result.message);
    this.host.connect(result.playerId);
    return result.playerId;
  }
  say(id: PlayerId, message: ClientMessage) { this.host.receive(id, message); }
  act(id: PlayerId, action: GameAction): ActionError | null {
    const requestId = ++this.requests;
    this.host.receive(id, { type: 'action', requestId, action });
    const reply = this.of(id, 'actionResult').at(-1);
    if (reply?.requestId !== requestId) throw new Error('No answer to action');
    return reply.error;
  }
  of<T extends ServerMessage['type']>(id: PlayerId, type: T): Of<T>[] {
    return this.sent.filter((s) => s.to === id && s.message.type === type).map((s) => s.message as Of<T>);
  }
  last<T extends ServerMessage['type']>(id: PlayerId, type: T): Of<T> {
    const message = this.of(id, type).at(-1);
    if (!message) throw new Error(`${id} never got ${type}`);
    return message;
  }
  view(id: PlayerId): GameView { return this.last(id, 'view').view; }
  token(id: PlayerId) { return this.last(id, 'seated').seatToken; }
  seatInfo(viewer: PlayerId, id: PlayerId) {
    return this.last(viewer, 'room').seats.find((s) => s.playerId === id);
  }

  /** Runs timers in small steps until a phase begins. */
  until(phase: GameState['phase']) {
    for (let i = 0; this.phase !== phase; i++) {
      if (i > 20_000) throw new Error(`Never reached ${phase}`);
      this.clock.advance(100);
    }
    this.clock.advance(400);
  }

  /** A started game between people only. */
  static people(count = 3, options: Partial<HostOptions> = {}, seed = 1) {
    const h = new Harness(options, seed);
    const ids = Array.from({ length: count }, (_, i) => h.enter(`Player ${i + 1}`));
    h.say(ids[0]!, { type: 'startGame' });
    h.clock.advance(400);
    return { h, ids };
  }

  /** The officer and merchants this round. */
  roles() {
    const officer = this.state.officerId;
    return { officer, merchants: this.state.players.map((p) => p.id).filter((id) => id !== officer) };
  }
}
