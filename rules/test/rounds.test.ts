import { describe, expect, test } from 'vitest';
import { BALANCE } from '@black-market/shared';
import { advancePhase, everyoneReady, nextPrices, splitPayment, stockFor, waitingOn } from '../src/index.ts';
import { Table } from './helpers.ts';

describe('game structure', () => {
  test.each([[3, 6, 2], [4, 4, 1], [5, 5, 1], [6, 6, 1]])('%i players: %i rounds, officer %i time(s) each', (n, rounds, times) => {
    const t = new Table(n);
    const officers: string[] = [];
    while (t.state.phase !== 'finished') {
      if (t.state.phase === 'market') officers.push(t.O);
      t.next();
    }
    expect(officers).toHaveLength(rounds);
    for (const p of t.state.players) expect(officers.filter((o) => o === p.id)).toHaveLength(times);
  });
  test('rejects bad tables', () => {
    expect(() => new Table(2)).toThrow();
    expect(() => new Table(7)).toThrow();
  });
  test('same seed gives the same game', () => {
    expect(new Table(5, BALANCE, 9).state).toEqual(new Table(5, BALANCE, 9).state);
  });
  test('officer starts the round with their wage', () => {
    const t = new Table();
    expect(t.coins(t.O)).toBe(60);
    expect(t.coins(t.A)).toBe(50);
  });
  test('advancing a finished game does nothing', () => {
    const t = new Table().to('finished');
    expect(advancePhase(t.state)).toEqual(t.state);
  });
  test('ties share the win', () => {
    const t = new Table().to('finished');
    expect(t.state.log.at(-1)).toMatchObject({ type: 'gameFinished', winners: t.state.players.map((p) => p.id) });
  });
});

describe('ready', () => {
  test('only the people who act are waited for', () => {
    const t = new Table().to('pack');
    expect(waitingOn(t.state)).toEqual([t.A, t.B, t.C]);
    for (const id of [t.A, t.B, t.C]) t.do(id, { type: 'setReady', ready: true });
    expect(everyoneReady(t.state)).toBe(true);
    t.pack(t.A, ['tea'], 'tea');
    expect(everyoneReady(t.state)).toBe(false);
    t.to('inspection');
    expect(waitingOn(t.state)).toEqual([t.O]);
  });
});

describe('packing', () => {
  test('charges half base price, rounded down on the whole crate, and refunds changes', () => {
    const t = new Table().to('pack');
    t.pack(t.A, ['cloth'], 'cloth');
    expect(t.coins(t.A)).toBe(48);
    t.pack(t.A, ['cloth', 'cloth'], 'cloth');
    expect(t.coins(t.A)).toBe(45);
    t.pack(t.A, [], 'cloth');
    expect(t.coins(t.A)).toBe(50);
    expect(t.state.crates).toEqual({});
  });
  test('contraband runs out, and returned goods go back in stock', () => {
    const t = new Table().to('pack'); // 3 merchants: 3 gems, 2 relics
    expect(t.state.stockStart).toEqual({ gems: 3, relics: 2 });
    t.pack(t.A, ['relics', 'relics'], 'tea');
    t.fails(t.B, { type: 'packCrate', items: ['relics'], declared: 'tea' }, 'sold_out');
    t.pack(t.A, ['relics', 'tea'], 'tea');
    t.pack(t.B, ['relics'], 'tea');
  });
  test('contraband cannot be bought and returned for ever', () => {
    const t = new Table().to('pack');
    for (let i = 0; i < 12; i++) t.pack(t.A, ['gems'], 'tea').pack(t.A, ['tea'], 'tea');
    t.fails(t.A, { type: 'packCrate', items: ['gems'], declared: 'tea' }, 'limit_reached');
    t.pack(t.A, ['spice'], 'spice');
  });
  test('refuses the officer, oversize, unaffordable and out-of-phase crates', () => {
    const t = new Table();
    t.fails(t.A, { type: 'packCrate', items: ['tea'], declared: 'tea' }, 'wrong_phase');
    t.to('pack');
    t.fails(t.O, { type: 'packCrate', items: ['tea'], declared: 'tea' }, 'not_allowed');
    t.fails(t.A, { type: 'packCrate', items: Array(6).fill('tea'), declared: 'tea' }, 'invalid');
    t.setCoins(t.A, 5).fails(t.A, { type: 'packCrate', items: ['relics'], declared: 'tea' }, 'cannot_afford');
    t.fails('stranger', { type: 'setReady', ready: true }, 'not_allowed');
  });
});

describe('inspection and settlement', () => {
  test('smuggler caught: goods seized, half base value paid, declared goods still sell', () => {
    const t = new Table().to('pack');
    t.pack(t.A, ['relics', 'gems', 'tea', 'tea'], 'tea'); // costs 18
    t.pack(t.B, ['spice'], 'spice').to('inspection');
    t.do(t.O, { type: 'inspectCrate', crateOf: t.A }).next();
    expect(t.coins(t.A)).toBe(50 - 18 - 14 + 8);
    expect(t.coins(t.O)).toBe(60 + 14);
  });
  test('undeclared legal goods are seized too', () => {
    const t = new Table().to('pack').pack(t0().A, ['tea', 'spice'], 'tea').to('inspection');
    t.do(t.O, { type: 'inspectCrate', crateOf: t.A }).next();
    expect(t.coins(t.A)).toBe(50 - 5 - 3 + 4);
  });
  test('honest crate opened: officer pays 2 per item', () => {
    const t = new Table().to('pack').pack(t0().A, ['tea', 'tea', 'tea'], 'tea').to('inspection');
    t.do(t.O, { type: 'inspectCrate', crateOf: t.A }).next();
    expect(t.coins(t.A)).toBe(50 - 6 + 6 + 12);
    expect(t.coins(t.O)).toBe(54);
  });
  test('a broke smuggler pays what they can', () => {
    const t = new Table().to('pack').pack(t0().A, ['relics', 'relics'], 'tea').setCoins(t0().A, 3).to('inspection');
    t.do(t.O, { type: 'inspectCrate', crateOf: t.A }).next();
    expect(t.coins(t.A)).toBe(0);
    expect(t.coins(t.O)).toBe(63);
  });
  test('a broke officer splits what they have, after collecting fines', () => {
    const t = new Table(5).to('pack');
    t.pack(t.A, Array(5).fill('tea'), 'tea').pack(t.B, Array(5).fill('tea'), 'tea').setCoins(t.O, 7).to('inspection');
    t.do(t.O, { type: 'inspectCrate', crateOf: t.A });
    t.fails(t.O, { type: 'inspectCrate', crateOf: t.B }, 'limit_reached'); // only 2 crates exist, so 1 opening
    t.next();
    expect(t.coins(t.O)).toBe(0);
    expect(splitPayment(7, [{ to: 'a', due: 10 }, { to: 'b', due: 10 }]).map((s) => s.paid)).toEqual([4, 3]);
  });
  test('opening rules', () => {
    const t = new Table().to('pack').pack(t0().A, ['tea'], 'tea').pack(t0().B, ['tea'], 'tea').pack(t0().C, ['tea'], 'tea');
    t.fails(t.O, { type: 'inspectCrate', crateOf: t.A }, 'wrong_phase').to('inspection');
    t.fails(t.A, { type: 'inspectCrate', crateOf: t.B }, 'not_allowed');
    t.fails(t.O, { type: 'inspectCrate', crateOf: t.O }, 'unknown_target');
    t.fails(t.O, { type: 'inspectCrate', crateOf: '__proto__' }, 'unknown_target');
    t.do(t.O, { type: 'inspectCrate', crateOf: t.A }).fails(t.O, { type: 'inspectCrate', crateOf: t.A }, 'invalid');
    t.do(t.O, { type: 'inspectCrate', crateOf: t.B }).fails(t.O, { type: 'inspectCrate', crateOf: t.C }, 'limit_reached');
  });
});

/** Player ids are the same for every default table, so this names them before the table exists. */
function t0() { return new Table(); }

describe('prices', () => {
  const flat = { tea: 100, cloth: 100, spice: 100, gems: 100, relics: 100 };
  test('sold goods fall, unsold goods rise', () => {
    const next = nextPrices(BALANCE, flat, ['tea', 'gems'], 3);
    expect(next.tea).toBeLessThan(100);
    expect(next.gems).toBeLessThan(100);
    expect(next.spice).toBeGreaterThan(100);
  });
  test('stay within 50-200%', () => {
    expect(nextPrices(BALANCE, { ...flat, tea: 51 }, Array(15).fill('tea'), 3).tea).toBe(50);
    expect(nextPrices(BALANCE, { ...flat, relics: 199 }, [], 3).relics).toBe(200);
  });
  test('stock rounds up', () => expect(stockFor(BALANCE, 3)).toEqual({ gems: 3, relics: 2 }));
});
