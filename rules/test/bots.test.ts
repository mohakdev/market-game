import { expect, test } from 'vitest';
import type { DealTerm, Good } from '@black-market/shared';
import { answerOffers, chooseInspection, makeRng, viewFor } from '../src/index.ts';
import { Table } from './helpers.ts';

const reply = (items: Good[], terms: (t: Table) => DealTerm[]) => {
  const t = new Table(5).to('pack');
  t.pack(t.A, items, 'tea').to('deals');
  t.offer(t.O, t.A, terms(t));
  return answerOffers(viewFor(t.state, t.A))[0]!.type;
};

test('a bot will not pay for a bet the officer controls', () => {
  expect(reply(['tea'], (t) => [
    { kind: 'coinsNow', from: t.A, amount: 20 },
    { kind: 'coinsIf', from: t.O, amount: 50, crateOf: t.A, condition: 'inspected' },
  ])).toBe('rejectDeal');
});

test('haggling over a share of sales does not reveal what a bot packed', () => {
  for (const amount of [5, 10, 15, 20, 30, 40, 55]) {
    const terms = (t: Table): DealTerm[] => [
      { kind: 'coinsNow', from: t.O, amount }, { kind: 'salesShare', from: t.A, percent: 100 },
    ];
    expect(reply(['tea', 'tea', 'tea'], terms)).toBe(reply(['gems', 'gems', 'relics'], terms));
  }
});

test('a bot officer keeps its word, whatever its style', () => {
  for (let seed = 1; seed <= 10; seed++) {
    for (const officer of ['lax', 'selective', 'heavy'] as const) {
      const t = new Table(5).to('pack');
      for (const id of [t.A, t.B, t.C]) t.pack(id, ['gems', 'cloth', 'cloth'], 'tea');
      t.to('deals').offer(t.A, t.O, [
        { kind: 'coinsNow', from: t.A, amount: 30 },
        { kind: 'handshake', from: t.O, promise: { type: 'wontInspect', crateOf: t.A } },
        { kind: 'handshake', from: t.O, promise: { type: 'willInspect', crateOf: t.B } },
      ]);
      t.do(t.O, answerOffers(viewFor(t.state, t.O))[0]!).to('inspection');
      const rng = makeRng(seed);
      const choose = () => chooseInspection(viewFor(t.state, t.O), { merchant: 'honest', officer, bribes: false }, rng);
      for (let id = choose(); id; id = choose()) t.do(t.O, { type: 'inspectCrate', crateOf: id });
      expect(t.state.opened).toContain(t.B);
      expect(t.state.opened).not.toContain(t.A);
    }
  }
});

test('a bot officer does not sell its word for a pittance', () => {
  const answer = (amount: number) => {
    const t = new Table(5).to('pack');
    t.pack(t.A, ['tea', 'tea', 'tea', 'tea', 'tea'], 'tea').to('deals');
    t.offer(t.A, t.O, [
      { kind: 'coinsNow', from: t.A, amount },
      { kind: 'handshake', from: t.O, promise: { type: 'wontInspect', crateOf: t.A } },
    ]);
    return answerOffers(viewFor(t.state, t.O))[0]!.type;
  };
  expect(answer(1)).toBe('rejectDeal');
  expect(answer(15)).toBe('acceptDeal');
});
