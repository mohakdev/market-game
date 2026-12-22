import { describe, expect, test } from 'vitest';
import type { GameState, Good } from '@black-market/shared';
import { viewFor } from '../src/index.ts';
import { Table } from './helpers.ts';

/**
 * The strongest leak test available: change only things the viewer must not know, and
 * their view has to stay identical, byte for byte.
 */
const sameView = (a: GameState, b: GameState, viewer: string) =>
  expect(JSON.stringify(viewFor(a, viewer))).toBe(JSON.stringify(viewFor(b, viewer)));

function play(secret: { items: Good[]; bribe: number; extraDeals: number }, phase: GameState['phase']) {
  const t = new Table(5).to('pack');
  t.pack(t.A, secret.items, 'tea').pack(t.B, ['tea', 'tea'], 'tea').pack(t.C, ['spice'], 'spice');
  if (phase === 'pack') return t;
  t.to('deals');
  t.offer(t.A, t.O, [{ kind: 'coinsIf', from: t.A, amount: secret.bribe, crateOf: t.A, condition: 'notInspected' }]).accept(t.O);
  for (let i = 0; i < secret.extraDeals; i++) {
    t.offer(t.A, t.O, [{ kind: 'coinsNow', from: t.A, amount: 1 }]);
    const d = t.lastDeal();
    t.do(t.O, { type: 'rejectDeal', dealId: d.id, version: 1 });
  }
  t.offer(t.B, t.C, [{ kind: 'coinsNow', from: t.B, amount: 1 }]);
  return t.to(phase);
}

describe('hidden information', () => {
  test.each(['pack', 'deals', 'inspection'] as const)('during %s, outsiders cannot tell two secret worlds apart', (phase) => {
    const one = play({ items: ['gems', 'gems', 'relics'], bribe: 20, extraDeals: 0 }, phase);
    const two = play({ items: ['tea', 'tea', 'tea'], bribe: 3, extraDeals: 4 }, phase);
    for (const viewer of [one.B, one.C]) sameView(one.state, two.state, viewer);
    if (phase !== 'deals' && phase !== 'inspection') sameView(one.state, two.state, one.O);
  });
  test('while packing, nobody sees that anyone has started', () => {
    const t = new Table().to('pack');
    const before = viewFor(t.state, t.O);
    t.pack(t.A, ['relics'], 'tea');
    expect(viewFor(t.state, t.O)).toEqual(before);
    expect(viewFor(t.state, t.B).stockStart).toEqual({ gems: 3, relics: 2 });
    expect(JSON.stringify(viewFor(t.state, t.B))).not.toContain('stockLeft');
  });
  test('after the reveal, an unopened crate and its sale stay private', () => {
    const t = play({ items: ['gems', 'gems'], bribe: 5, extraDeals: 0 }, 'reveal');
    for (const viewer of [t.O, t.B]) {
      const view = viewFor(t.state, viewer);
      const a = view.players.find((p) => p.id === t.A)!;
      expect(a.crate).toEqual({ count: 2, declared: 'tea', opened: false, items: null });
      expect(view.log.some((e) => e.type === 'crateTruth' || (e.type === 'goodsSold' && e.merchantId === t.A))).toBe(false);
    }
  });
  test('coins are public, but stand still while they would give a crate or a bribe away', () => {
    const t = new Table(5);
    const seen = (viewer: string, id: string) => viewFor(t.state, viewer).players.find((p) => p.id === id)!.coins;
    expect(seen(t.B, t.O)).toBe(60);
    expect(seen(t.B, t.A)).toBe(50);
    t.to('pack').pack(t.A, ['relics', 'relics'], 'tea').to('deals');
    t.offer(t.A, t.O, [{ kind: 'coinsNow', from: t.A, amount: 5 }]).accept(t.O).to('inspection');
    expect(seen(t.A, t.A)).toBe(t.coins(t.A));
    expect(t.coins(t.A)).toBeLessThan(50);
    expect(seen(t.B, t.A)).toBe(50);
    expect(seen(t.B, t.O)).toBe(60);
    for (const phase of ['reveal', 'market'] as const) {
      t.to(phase);
      for (const p of t.state.players) expect(seen(t.B, p.id)).toBe(p.coins);
    }
  });
  test('log numbering has no gaps that would count hidden events', () => {
    const t = play({ items: ['gems'], bribe: 5, extraDeals: 3 }, 'inspection');
    expect(viewFor(t.state, t.C).log.map((e, i) => e.seq === i)).not.toContain(false);
  });
  test('internal fields never appear in a view', () => {
    const t = play({ items: ['gems'], bribe: 5, extraDeals: 0 }, 'reveal');
    const json = JSON.stringify(viewFor(t.state, t.B));
    for (const key of ['stockLeft', 'bankIssued', 'visibleTo', 'seed']) expect(json).not.toContain(key);
  });
  test('everything is revealed at the end', () => {
    const t = play({ items: ['gems', 'gems'], bribe: 5, extraDeals: 0 }, 'finished');
    const view = viewFor(t.state, t.C);
    expect(view.players.map((p) => p.coins)).toEqual(t.state.players.map((p) => p.coins));
    expect(view.deals).toHaveLength(2);
    expect(view.log).toHaveLength(t.state.log.length);
    expect(view.winners).not.toBeNull();
  });
  test('refuses to build a view for a stranger', () => {
    expect(() => viewFor(new Table().state, 'nobody')).toThrow();
  });
});
