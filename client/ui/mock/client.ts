/** Dev only. Runs the real rules and bots in the browser, and publishes only what viewFor allows. */
import {
  LIMITS, PHASE_SECONDS,
} from '@black-market/shared';
import type { ActionError, ClientMessage, GameAction, GameState, Phase, PlayerId, SeatInfo } from '@black-market/shared';
import {
  advancePhase, answerOffers, applyAction, bribeOffer, casualBot, chooseInspection, createGame, everyoneReady,
  makeRng, packOptions, viewFor,
} from '@black-market/rules';
import type { BotStyle } from '@black-market/rules';
import type { ClientState, GameClient } from '../../contract.ts';

const YOU = 'you';
const BOT_NAMES = ['Wilhelmina Drake', 'Otto', 'Saltmarsh Pete', 'Inez', 'Bartholomew Reed'];
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

export class MockClient implements GameClient {
  private state: ClientState = {
    connection: 'idle', problem: null, roomCode: null, you: null, hostId: null, seats: [], started: false,
    view: null, phaseEndsAt: null, chat: [], muted: [], notices: [],
  };
  private game: GameState | null = null;
  private listeners = new Set<() => void>();
  private rng = makeRng(Date.now());
  private styles = new Map<PlayerId, BotStyle>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private ids = 1;
  private name = 'You';
  private seed = Date.now() % 100_000;
  paused = false;
  /** Turns off the clock's bots, so a screenshot always finds the same screen. */
  still = false;

  getState = () => this.state;
  subscribe = (l: () => void) => { this.listeners.add(l); return () => void this.listeners.delete(l); };
  private set(patch: Partial<ClientState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  // -------------------------------------------------------- room

  async createRoom(nickname: string) { await this.sit(nickname, 'LAMP7', YOU); }
  async joinRoom(code: string, nickname: string) {
    if (code === 'NOPE') {
      await wait(300);
      this.set({ connection: 'idle', problem: null });
      throw new Error('There is no room with that code. Check the invite and try again.');
    }
    await this.sit(nickname, code, YOU);
  }
  private async sit(nickname: string, roomCode: string, hostId: PlayerId) {
    this.set({ connection: 'connecting', problem: null });
    await wait(300);
    this.name = nickname;
    this.set({
      connection: 'online', roomCode, you: YOU, hostId,
      seats: [{ playerId: YOU, name: nickname, control: 'human', connected: true }],
    });
  }

  async act(action: GameAction): Promise<ActionError | null> {
    await wait(this.still ? 0 : 90);
    return this.apply(YOU, action);
  }

  send(m: Exclude<ClientMessage, { type: 'action' }>) {
    const { seats, muted } = this.state;
    if (m.type === 'chat') this.say(YOU, m.to, m.text);
    if (m.type === 'mute') this.set({ muted: m.muted ? [...muted, m.playerId] : muted.filter((id) => id !== m.playerId) });
    if (m.type === 'addBot' && seats.length < 6) this.set({ seats: [...seats, this.bot(seats)] });
    if (m.type === 'removeSeat') this.set({ seats: seats.filter((s) => s.playerId !== m.playerId) });
    if (m.type === 'startGame') this.begin();
    if (m.type === 'playAgain') { this.stopTimers(); this.game = null; this.set({ view: null, started: false, phaseEndsAt: null }); }
    if (m.type === 'leave') this.leave();
  }

  leave() {
    this.stopTimers();
    this.game = null;
    this.set({ connection: 'idle', problem: null, roomCode: null, you: null, hostId: null, seats: [], started: false, view: null, phaseEndsAt: null, chat: [] });
  }

  private bot(seats: SeatInfo[]): SeatInfo {
    const name = BOT_NAMES.find((n) => !seats.some((s) => s.name === n))!;
    return { playerId: `bot-${name}`, name: name.slice(0, LIMITS.nicknameLength), control: 'bot', connected: true };
  }

  say(from: PlayerId, to: PlayerId | null, text: string) {
    this.set({ chat: [...this.state.chat, { id: this.ids++, from, to, text, sentAt: Date.now() }] });
  }
  notice(text: string) { this.set({ notices: [...this.state.notices, { id: this.ids++, text }] }); }

  // -------------------------------------------------------- game

  private begin() {
    this.stopTimers();
    this.game = createGame({ players: this.state.seats.map((s) => ({ id: s.playerId, name: s.name })), seed: this.seed++ });
    for (const s of this.state.seats) this.styles.set(s.playerId, casualBot(this.rng));
    this.set({ started: true });
    this.phaseBegan();
  }

  private publish() {
    this.set({ view: this.game && viewFor(this.game, YOU) });
  }

  private apply(id: PlayerId, action: GameAction): ActionError | null {
    if (!this.game) return { code: 'wrong_phase', message: 'There is no game yet.' };
    const result = applyAction(this.game, id, action);
    if (!result.ok) return result.error;
    this.game = result.state;
    this.publish();
    if (!this.still) {
      if (action.type === 'offerDeal' || action.type === 'counterDeal') this.later(1500, () => this.botsAnswer());
      if (everyoneReady(this.game)) this.later(500, () => { if (this.game && everyoneReady(this.game)) this.next(); });
    }
    return null;
  }

  private later(ms: number, work: () => void) {
    const phase = this.game?.phase, round = this.game?.round;
    const t = setTimeout(() => {
      this.timers.delete(t);
      if (this.game?.phase === phase && this.game?.round === round) work();
    }, ms);
    this.timers.add(t);
  }
  private stopTimers() { this.timers.forEach(clearTimeout); this.timers.clear(); }

  private next() {
    if (!this.game || this.game.phase === 'finished') return;
    this.game = advancePhase(this.game);
    this.phaseBegan();
  }

  private phaseBegan() {
    this.stopTimers();
    const game = this.game!;
    const timed = !this.paused && game.phase !== 'finished';
    const ms = timed ? PHASE_SECONDS[game.phase as Exclude<Phase, 'finished'>] * 1000 : 0;
    this.set({ phaseEndsAt: timed ? Date.now() + ms : null, view: viewFor(game, YOU) });
    if (timed) this.later(ms, () => this.next());
    if (this.still || game.phase === 'finished') return;
    for (const { id } of game.players) if (id !== YOU) this.later(1500 + this.rng() * 5000, () => this.botTurn(id));
  }

  private botTurn(id: PlayerId) {
    const game = this.game!;
    const officer = id === game.officerId;
    if (game.phase === 'inspection') {
      if (!officer) return;
      const target = chooseInspection(viewFor(game, id), this.styles.get(id)!, this.rng);
      if (target) {
        this.apply(id, { type: 'inspectCrate', crateOf: target });
        this.later(5000, () => this.botTurn(id));
        return;
      }
    } else this.botMoves(id);
    this.later(game.phase === 'deals' ? 12_000 : 800, () => this.apply(id, { type: 'setReady', ready: true }));
  }

  private botMoves(id: PlayerId) {
    const game = this.game!;
    const view = viewFor(game, id);
    if (game.phase === 'pack' && id !== game.officerId) {
      packOptions(view, this.styles.get(id)!, this.rng).some((option) => this.apply(id, option) === null);
    }
    if (game.phase === 'deals') {
      const offer = bribeOffer(view, this.styles.get(id)!, this.rng);
      if (offer) this.apply(id, offer);
    }
  }

  private botsAnswer() {
    for (const { id } of this.game!.players) {
      if (id !== YOU) for (const a of answerOffers(viewFor(this.game!, id))) this.apply(id, a);
    }
  }

  // -------------------------------------------------------- dev controls

  setPaused(paused: boolean) {
    this.paused = paused;
    if (!this.game || this.game.phase === 'finished') return;
    if (paused) { this.stopTimers(); this.set({ phaseEndsAt: null }); } else this.phaseBegan();
  }
  skip() { this.next(); }
  connection(connection: ClientState['connection'], problem: string | null = null) { this.set({ connection, problem }); }

  /** Plays forward at once, bots standing in for you, until the phase and your role match. */
  jump(o: { players: number; phase: Phase; role: 'officer' | 'merchant'; seed: number; round?: number }) {
    this.stopTimers();
    this.seed = o.seed;
    this.rng = makeRng(o.seed);
    const seats: SeatInfo[] = [{ playerId: YOU, name: this.name, control: 'human', connected: true }];
    while (seats.length < o.players) seats.push(this.bot(seats));
    if (seats[3]) seats[3] = { ...seats[3], control: 'standIn', connected: false };
    if (seats[4]) seats[4] = { ...seats[4], control: 'human' };
    this.set({ connection: 'online', roomCode: 'LAMP7', you: YOU, hostId: YOU, seats, started: true, chat: [], problem: null });
    this.game = createGame({ players: seats.map((s) => ({ id: s.playerId, name: s.name })), seed: o.seed });
    seats.forEach((s, i) => this.styles.set(s.playerId, { merchant: i % 3 === 1 ? 'honest' : 'mixed', officer: 'selective', bribes: true }));

    const quiet = this.still;
    this.still = true;
    const matches = () => this.game!.phase === o.phase && this.game!.round >= (o.round ?? 1) &&
      (o.phase === 'finished' || (this.game!.officerId === YOU) === (o.role === 'officer'));
    while (!matches() && this.game.phase !== 'finished') {
      this.playPhase();
      this.game = advancePhase(this.game);
    }
    this.still = quiet;
    this.phaseBegan();
  }

  private playPhase() {
    const ids = this.game!.players.map((p) => p.id);
    if (this.game!.phase === 'inspection') {
      const officer = this.game!.officerId;
      for (;;) {
        const target = chooseInspection(viewFor(this.game!, officer), this.styles.get(officer)!, this.rng);
        if (!target || this.apply(officer, { type: 'inspectCrate', crateOf: target })) break;
      }
      return;
    }
    ids.forEach((id) => this.botMoves(id));
    if (this.game!.phase === 'deals') {
      this.demoDeals();
      for (const id of ids) if (id !== YOU) for (const a of answerOffers(viewFor(this.game!, id))) this.apply(id, a);
      for (const d of this.game!.deals) if (d.status === 'open' && d.terms.some((t) => t.kind === 'handshake')) {
        this.apply(d.offeredBy === d.parties[0] ? d.parties[1] : d.parties[0], { type: 'acceptDeal', dealId: d.id, version: d.version });
      }
    }
  }

  /** Things bots never do by themselves: tips, written promises and chatter. */
  demoDeals() {
    const g = this.game!;
    if (g.phase !== 'deals') return;
    const rivals = g.players.filter((p) => p.id !== YOU && p.id !== g.officerId).map((p) => p.id);
    const [a, b] = rivals;
    if (!a) return;
    const crate = b && g.crates[b] ? b : Object.keys(g.crates)[0];
    if (crate) this.apply(a, { type: 'offerDeal', to: YOU, terms: [
      { kind: 'handshake', from: a, promise: { type: 'crateHasContraband', crateOf: crate } },
      { kind: 'handshake', from: a, promise: { type: 'freeText', text: 'I will keep quiet about your crate when I am officer' } },
      { kind: 'coinsNow', from: YOU, amount: 3 },
    ] });
    if (g.officerId !== YOU && g.crates[YOU]) this.apply(g.officerId, { type: 'offerDeal', to: YOU, terms: [
      { kind: 'coinsIf', from: YOU, amount: 8, crateOf: YOU, condition: 'notInspected' },
      { kind: 'handshake', from: g.officerId, promise: { type: 'wontInspect', crateOf: YOU } },
    ] });
  }
  chatter() {
    const g = this.game!;
    const [a, b] = g.players.filter((p) => p.id !== YOU).map((p) => p.id) as [string, string];
    this.say(a, null, 'Five Tea. Very normal amount of Tea.');
    this.say(b, null, 'That crate is ticking, by the way');
    this.say(YOU, null, 'Mine is all Cloth, open it if you like');
    this.say(a, YOU, 'Give me 8 and I never saw your crate');
    this.say(YOU, a, 'Six, and I tell you who has the Relics');
    this.say(a, YOU, 'Seven');
  }
}
