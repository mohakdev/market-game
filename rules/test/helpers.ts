import { expect } from 'vitest';
import type { ActionErrorCode, Balance, DealTerm, GameAction, GameState, Good, LegalGood, PlayerId } from '@black-market/shared';
import { BALANCE } from '@black-market/shared';
import { advancePhase, applyAction, createGame, merchantIds } from '../src/index.ts';

/** A tiny driver so tests read like a story. O is the officer; A, B, ... are merchants in order. */
export class Table {
  state: GameState;
  constructor(players = 4, balance: Balance = BALANCE, seed = 1) {
    this.state = createGame({
      players: Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), seed, balance,
    });
  }
  get O() { return this.state.officerId; }
  get A() { return merchantIds(this.state)[0]!; }
  get B() { return merchantIds(this.state)[1]!; }
  get C() { return merchantIds(this.state)[2]!; }

  do(id: PlayerId, action: GameAction) {
    const r = applyAction(this.state, id, action);
    if (!r.ok) throw new Error(`${action.type} failed: ${r.error.code} ${r.error.message}`);
    this.state = r.state;
    return this;
  }
  fails(id: PlayerId, action: GameAction, code: ActionErrorCode) {
    const before = structuredClone(this.state);
    const r = applyAction(this.state, id, action);
    expect(r.ok ? 'ok' : r.error.code).toBe(code);
    expect(this.state).toEqual(before);
    return this;
  }
  next() { this.state = advancePhase(this.state); return this; }
  to(phase: GameState['phase']) {
    for (let i = 0; this.state.phase !== phase; i++) {
      if (i > 60) throw new Error(`never reached ${phase}`);
      this.next();
    }
    return this;
  }
  pack(id: PlayerId, items: Good[], declared: LegalGood) { return this.do(id, { type: 'packCrate', items, declared }); }
  coins(id: PlayerId) { return this.state.players.find((p) => p.id === id)!.coins; }
  setCoins(id: PlayerId, coins: number) {
    this.state = structuredClone(this.state);
    const p = this.state.players.find((x) => x.id === id)!;
    this.state.bankIssued += coins - p.coins;
    p.coins = coins;
    return this;
  }
  lastDeal() { return this.state.deals.at(-1)!; }
  offer(from: PlayerId, to: PlayerId, terms: DealTerm[]) { return this.do(from, { type: 'offerDeal', to, terms }); }
  accept(by: PlayerId, deal = this.lastDeal()) {
    return this.do(by, { type: 'acceptDeal', dealId: deal.id, version: deal.version });
  }
}

export function checkInvariants(s: GameState) {
  for (const p of s.players) {
    expect(Number.isInteger(p.coins)).toBe(true);
    expect(p.coins).toBeGreaterThanOrEqual(0);
  }
  const escrow = s.deals.filter((d) => d.status === 'accepted').reduce((sum, d) =>
    sum + d.terms.reduce((t, term, i) => t + (term.kind === 'coinsIf' && d.outcomes[i] === null ? term.amount : 0), 0), 0);
  const total = s.players.reduce((sum, p) => sum + p.coins, 0);
  expect(total + escrow).toBe(s.players.length * s.balance.startingCoins + s.bankIssued);
  if (s.phase === 'reveal' || s.phase === 'market' || s.phase === 'finished') expect(escrow).toBe(0);
  for (const g of ['gems', 'relics'] as const) {
    const packed = Object.values(s.crates).flatMap((c) => c.items).filter((i) => i === g).length;
    expect(packed + s.stockLeft[g]).toBe(s.stockStart[g]);
  }
  for (const pct of Object.values(s.pricePct)) {
    expect(pct).toBeGreaterThanOrEqual(50);
    expect(pct).toBeLessThanOrEqual(200);
  }
  expect(s.opened.length).toBeLessThanOrEqual(Math.ceil(Object.keys(s.crates).length / 2));
}
