import { expect, test } from 'vitest';
import type { DealTerm, Good } from '@black-market/shared';
import { answerOffers, viewFor } from '../src/index.ts';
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
