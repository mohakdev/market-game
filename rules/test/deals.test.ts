import { describe, expect, test } from 'vitest';
import type { DealTerm } from '@black-market/shared';
import { viewFor } from '../src/index.ts';
import { Table, checkInvariants } from './helpers.ts';

const packed = (n = 4) => {
  const t = new Table(n).to('pack');
  t.pack(t.A, ['gems', 'gems'], 'tea').pack(t.B, ['tea', 'tea'], 'tea').pack(t.C, ['spice'], 'spice');
  return t.to('deals');
};
const now = (from: string, amount: number): DealTerm => ({ kind: 'coinsNow', from, amount });
const cond = (from: string, amount: number, crateOf: string, condition: 'inspected' | 'notInspected' = 'notInspected'): DealTerm =>
  ({ kind: 'coinsIf', from, amount, crateOf, condition });
const share = (from: string, percent: number): DealTerm => ({ kind: 'salesShare', from, percent });

describe('escrow', () => {
  test('coins now move at once', () => {
    const t = packed();
    const [a, o] = [t.coins(t.A), t.coins(t.O)];
    t.offer(t.A, t.O, [now(t.A, 10)]).accept(t.O);
    expect([t.coins(t.A), t.coins(t.O)]).toEqual([a - 10, o + 10]);
  });
  test('conditional coins are locked, then paid or returned', () => {
    for (const open of [true, false]) {
      const t = packed();
      const o = t.coins(t.O);
      t.offer(t.A, t.O, [cond(t.A, 20, t.A)]).accept(t.O);
      expect(t.coins(t.A)).toBe(18);
      expect(viewFor(t.state, t.A).escrow).toBe(20);
      expect(t.coins(t.O)).toBe(o);
      t.next();
      if (open) t.do(t.O, { type: 'inspectCrate', crateOf: t.A });
      t.next();
      expect(t.lastDeal().outcomes[0]).toEqual({ result: open ? 'returned' : 'paid', amount: 20 });
      // Opened: escrow comes back first, then the 12-coin fine is taken in full.
      expect(t.coins(t.A)).toBe(open ? 38 - 12 : 18 + 28);
      checkInvariants(t.state);
    }
  });
  test('the same coins cannot be promised twice', () => {
    const t = packed(); // A has 38
    t.offer(t.A, t.O, [cond(t.A, 30, t.A)]).offer(t.A, t.B, [now(t.A, 30)]);
    const [first, second] = t.state.deals;
    t.accept(t.O, first).accept(t.B, second);
    expect(t.state.deals.map((d) => d.status)).toEqual(['accepted', 'lapsed']);
    expect(t.coins(t.A)).toBe(8);
    checkInvariants(t.state);
  });
  test('an accept that fails for lack of funds looks just like a withdrawal', () => {
    const see = (how: 'lapse' | 'withdraw') => {
      const t = packed();
      t.offer(t.A, t.B, [now(t.A, 30)]);
      const deal = t.lastDeal();
      if (how === 'lapse') t.setCoins(t.A, 0).accept(t.B, deal);
      else t.do(t.A, { type: 'rejectDeal', dealId: deal.id, version: 1 });
      if (how === 'withdraw') t.fails(t.B, { type: 'acceptDeal', dealId: deal.id, version: 1 }, 'stale_offer');
      const { deals, log } = viewFor(t.state, t.B);
      return { deals, log };
    };
    expect(see('lapse')).toEqual(see('withdraw'));
    expect(see('lapse').deals[0]!.status).toBe('unavailable');
  });
  test('both sides need cover before anything moves; incoming coins do not count', () => {
    const t = packed().setCoins(packed().B, 0);
    t.offer(t.A, t.B, [now(t.A, 10), now(t.B, 5)]);
    const d = t.lastDeal();
    t.fails(t.B, { type: 'acceptDeal', dealId: d.id, version: 1 }, 'cannot_afford');
  });
  test('cannot offer coins you lack', () => {
    const t = packed();
    t.fails(t.A, { type: 'offerDeal', to: t.O, terms: [cond(t.A, 20, t.A), now(t.A, 19)] }, 'cannot_afford');
  });
  test('asking for more than someone has does not tell you so', () => {
    const t = packed();
    t.offer(t.A, t.O, [now(t.O, 9999)]);
    expect(t.lastDeal().status).toBe('open');
  });
  test('a bet on someone else’s crate pays out', () => {
    const t = packed();
    const c = t.coins(t.C);
    t.offer(t.B, t.C, [cond(t.B, 7, t.A, 'inspected')]).accept(t.C).next();
    t.do(t.O, { type: 'inspectCrate', crateOf: t.A }).next();
    expect(t.coins(t.C)).toBe(c + 7 + 6);
  });
});

describe('sales shares', () => {
  test('are paid from this round’s sales, rounded down', () => {
    const t = packed();
    const o = t.coins(t.O);
    t.offer(t.A, t.O, [share(t.A, 33)]).accept(t.O).to('reveal');
    // 2 gems at 120% of 12 = 28
    expect(t.coins(t.O)).toBe(o + 9);
    expect(t.coins(t.A)).toBe(38 + 28 - 9);
  });
  test('cannot total more than 100%', () => {
    const t = packed();
    t.offer(t.A, t.O, [share(t.A, 60)]).offer(t.A, t.B, [share(t.A, 41)]);
    const [one, two] = t.state.deals;
    t.accept(t.O, one).accept(t.B, two);
    expect(t.state.deals[1]!.status).toBe('lapsed');
    t.fails(t.A, { type: 'offerDeal', to: t.C, terms: [share(t.A, 41)] }, 'cannot_afford');
    t.offer(t.A, t.C, [share(t.A, 40)]).accept(t.C);
    expect(viewFor(t.state, t.A).salesPromisedPct).toBe(100);
  });
  test('a seized crate pays nothing', () => {
    const t = packed();
    t.offer(t.A, t.O, [share(t.A, 100)]).accept(t.O).next();
    t.do(t.O, { type: 'inspectCrate', crateOf: t.A }).next();
    expect(t.lastDeal().outcomes[0]).toEqual({ result: 'paid', amount: 0 });
  });
});

describe('negotiation', () => {
  test('counter then accept; stale versions fail', () => {
    const t = packed();
    t.offer(t.A, t.O, [now(t.A, 5)]);
    const v1 = t.lastDeal();
    t.fails(t.A, { type: 'acceptDeal', dealId: v1.id, version: 1 }, 'not_allowed');
    t.do(t.O, { type: 'counterDeal', dealId: v1.id, version: 1, terms: [now(t.A, 15)] });
    t.fails(t.O, { type: 'acceptDeal', dealId: v1.id, version: 1 }, 'stale_offer');
    t.fails(t.A, { type: 'acceptDeal', dealId: v1.id, version: 1 }, 'stale_offer');
    t.accept(t.A);
    expect(t.coins(t.A)).toBe(23);
  });
  test('two accepts of one offer: the second fails and coins move once', () => {
    const t = packed();
    t.offer(t.A, t.O, [now(t.A, 5)]).accept(t.O);
    const d = t.lastDeal();
    t.fails(t.O, { type: 'acceptDeal', dealId: d.id, version: d.version }, 'stale_offer');
    expect(t.coins(t.A)).toBe(33);
  });
  test('a withdrawal and an accept at the same moment: whichever lands first wins', () => {
    const t = packed();
    t.offer(t.A, t.O, [now(t.A, 5)]);
    const d = t.lastDeal();
    t.do(t.A, { type: 'rejectDeal', dealId: d.id, version: 1 });
    t.fails(t.O, { type: 'acceptDeal', dealId: d.id, version: 1 }, 'stale_offer');
  });
  test('open offers expire with the phase and cannot be accepted late', () => {
    const t = packed();
    t.offer(t.A, t.O, [now(t.A, 5)]).next();
    const d = t.lastDeal();
    expect(d.status).toBe('expired');
    t.fails(t.O, { type: 'acceptDeal', dealId: d.id, version: 1 }, 'wrong_phase');
    expect(t.coins(t.A)).toBe(38);
  });
  test('outsiders cannot touch a deal, and get no hint that it exists', () => {
    const t = packed();
    t.offer(t.A, t.O, [now(t.A, 5)]);
    const d = t.lastDeal();
    t.fails(t.B, { type: 'acceptDeal', dealId: d.id, version: 1 }, 'unknown_target');
    t.fails(t.B, { type: 'acceptDeal', dealId: 'nope', version: 1 }, 'unknown_target');
  });
  test('offers and counters are capped per round', () => {
    const t = packed();
    for (let i = 0; i < 20; i++) {
      t.offer(t.A, t.O, [now(t.A, 1)]);
      t.do(t.A, { type: 'rejectDeal', dealId: t.lastDeal().id, version: 1 });
    }
    t.fails(t.A, { type: 'offerDeal', to: t.O, terms: [now(t.A, 1)] }, 'limit_reached');
    t.offer(t.B, t.O, [now(t.B, 1)]);
  });
  test('nonsense terms are refused', () => {
    const t = packed();
    const bad = (terms: DealTerm[]) => t.fails(t.A, { type: 'offerDeal', to: t.O, terms }, 'invalid');
    bad([]);
    bad([now(t.B, 5)]);
    bad([cond(t.A, 5, t.O)]);
    bad([share(t.O, 10)]);
    bad([{ kind: 'handshake', from: t.A, promise: { type: 'wontInspect', crateOf: t.A } }]);
    t.fails(t.A, { type: 'offerDeal', to: t.A, terms: [now(t.A, 1)] }, 'unknown_target');
  });
  test('open offers per pair are limited', () => {
    const t = packed();
    for (let i = 0; i < 3; i++) t.offer(t.A, t.O, [now(t.A, 1)]);
    t.fails(t.O, { type: 'offerDeal', to: t.A, terms: [now(t.A, 1)] }, 'limit_reached');
  });
  test('an offer leaves readiness alone: it is public, so a change would reveal the offer', () => {
    const t = packed().do(packed().O, { type: 'setReady', ready: true });
    const before = viewFor(t.state, t.B);
    t.offer(t.A, t.O, [now(t.A, 1)]);
    expect(viewFor(t.state, t.B)).toEqual(before);
  });
});

describe('handshakes', () => {
  test('do not stop anyone, but are judged', () => {
    const t = packed();
    t.offer(t.O, t.A, [
      { kind: 'handshake', from: t.O, promise: { type: 'wontInspect', crateOf: t.A } },
      { kind: 'handshake', from: t.A, promise: { type: 'crateHonest', crateOf: t.A } },
      { kind: 'handshake', from: t.A, promise: { type: 'freeText', text: 'I owe you one' } },
    ]).accept(t.A);
    const d = t.lastDeal();
    t.fails(t.O, { type: 'judgePromise', dealId: d.id, termIndex: 2, kept: true }, 'wrong_phase').next();
    t.do(t.O, { type: 'inspectCrate', crateOf: t.A }).next();
    expect(t.lastDeal().outcomes.map((o) => o!.result)).toEqual(['broken', 'broken', 'unjudged']);
    t.fails(t.A, { type: 'judgePromise', dealId: d.id, termIndex: 2, kept: true }, 'not_allowed');
    t.fails(t.O, { type: 'judgePromise', dealId: d.id, termIndex: 0, kept: true }, 'invalid');
    t.do(t.O, { type: 'judgePromise', dealId: d.id, termIndex: 2, kept: false });
    t.fails(t.O, { type: 'judgePromise', dealId: d.id, termIndex: 2, kept: true }, 'invalid');
  });
  const officerPromise = (t: Table, type: 'willInspect' | 'wontInspect', crateOf: string): DealTerm =>
    ({ kind: 'handshake', from: t.O, promise: { type, crateOf } });
  const fallen = (t: Table) => t.state.log.filter((e) => e.type === 'wordBroken');

  test('opening a crate the officer promised to leave costs them everything, and the port keeps it', () => {
    const t = packed();
    t.offer(t.A, t.O, [now(t.A, 10), officerPromise(t, 'wontInspect', t.A)]).accept(t.O).to('inspection');
    const [a, b] = [t.coins(t.A), t.coins(t.B)];
    t.do(t.O, { type: 'inspectCrate', crateOf: t.A }).next();
    expect(t.coins(t.O)).toBe(0);
    // 60 to start, a 10 coin bribe and a 12 coin fine: this round's income goes too.
    expect(fallen(t)).toMatchObject([{ playerId: t.O, lost: 82, visibleTo: 'all' }]);
    expect(t.coins(t.A)).toBe(a - 12);
    expect(t.coins(t.B)).toBe(b + 8);
    expect(viewFor(t.state, t.B).players.find((p) => p.id === t.O)!.coins).toBe(0);
    checkInvariants(t.state);
  });
  test('so does leaving shut a crate they promised to open', () => {
    const t = packed();
    t.offer(t.B, t.O, [now(t.B, 5), officerPromise(t, 'willInspect', t.A)]).accept(t.O).to('reveal');
    expect(t.coins(t.O)).toBe(0);
    expect(fallen(t)).toMatchObject([{ playerId: t.O, lost: 65 }]);
    checkInvariants(t.state);
  });
  test('a kept word, a false tip and a broken written promise cost nothing', () => {
    const t = packed();
    t.offer(t.A, t.O, [
      officerPromise(t, 'wontInspect', t.A), officerPromise(t, 'willInspect', t.B),
      { kind: 'handshake', from: t.A, promise: { type: 'crateHonest', crateOf: t.A } },
      { kind: 'handshake', from: t.A, promise: { type: 'freeText', text: 'x' } },
    ]).accept(t.O).to('inspection').do(t.O, { type: 'inspectCrate', crateOf: t.B }).next();
    const before = t.state.players.map((p) => p.coins);
    t.do(t.O, { type: 'judgePromise', dealId: t.lastDeal().id, termIndex: 3, kept: false });
    expect(t.lastDeal().outcomes.map((o) => o!.result)).toEqual(['kept', 'kept', 'broken', 'broken']);
    expect(t.state.players.map((p) => p.coins)).toEqual(before);
    expect(fallen(t)).toEqual([]);
  });
  test('an officer cannot make promises that are impossible to keep together', () => {
    const t = packed();
    const offer = (terms: DealTerm[]) => ({ type: 'offerDeal' as const, to: t.A, terms });
    t.fails(t.O, offer([officerPromise(t, 'wontInspect', t.A), officerPromise(t, 'willInspect', t.A)]), 'invalid');
    // Three crates, so two inspections.
    t.fails(t.O, offer([t.A, t.B, t.C].map((id) => officerPromise(t, 'willInspect', id))), 'invalid');
    t.offer(t.A, t.O, [now(t.A, 1), officerPromise(t, 'wontInspect', t.A)]).accept(t.O);
    t.offer(t.B, t.O, [now(t.B, 1), officerPromise(t, 'willInspect', t.A)]);
    t.fails(t.O, { type: 'acceptDeal', dealId: t.lastDeal().id, version: 1 }, 'invalid');
  });
  test('an officer’s offer lapses once another deal makes it impossible', () => {
    const t = packed();
    t.offer(t.O, t.B, [officerPromise(t, 'willInspect', t.A)]);
    const open = t.lastDeal();
    t.offer(t.A, t.O, [now(t.A, 1), officerPromise(t, 'wontInspect', t.A)]).accept(t.O);
    t.accept(t.B, open);
    expect(t.state.deals[0]!.status).toBe('lapsed');
    expect(viewFor(t.state, t.B).deals[0]!.status).toBe('unavailable');
  });
  test('a tip about an unopened crate is not confirmed until the game ends', () => {
    const t = packed();
    t.offer(t.B, t.C, [{ kind: 'handshake', from: t.B, promise: { type: 'crateHasContraband', crateOf: t.A } }]).accept(t.C);
    t.to('reveal');
    expect(t.lastDeal().outcomes[0]).toEqual({ result: 'kept' });
    expect(viewFor(t.state, t.C).deals[0]!.outcomes[0]).toEqual({ result: 'unjudged' });
    expect(viewFor(t.state, t.C).log.some((e) => e.type === 'termSettled')).toBe(false);
    t.to('finished');
    expect(viewFor(t.state, t.C).deals[0]!.outcomes[0]).toEqual({ result: 'kept' });
  });
});
