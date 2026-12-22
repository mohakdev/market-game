import { describe, expect, test } from 'vitest';
import { ClientMessageSchema, GameActionSchema, GOODS, LEGAL_GOODS } from '@black-market/shared';
import type { DealTerm, GameAction, GameState } from '@black-market/shared';
import { advancePhase, applyAction, createGame, makeRng, viewFor } from '../src/index.ts';
import { mixedTables } from '../sim/balance.ts';
import { BALANCE } from '@black-market/shared';
import { checkInvariants } from './helpers.ts';

function randomAction(s: GameState, me: string, rng: () => number): GameAction {
  const int = (n: number) => Math.floor(rng() * n);
  const any = <T>(xs: readonly T[]) => xs[int(xs.length)]!;
  const who = () => any(s.players).id;
  const crate = () => (rng() < 0.9 && Object.keys(s.crates).length ? any(Object.keys(s.crates)) : who());
  const term = (a: string, b: string): DealTerm => any<() => DealTerm>([
    () => ({ kind: 'coinsNow', from: any([a, b]), amount: 1 + int(30) }),
    () => ({ kind: 'coinsIf', from: any([a, b]), amount: 1 + int(30), crateOf: crate(), condition: any(['inspected', 'notInspected']) }),
    () => ({ kind: 'salesShare', from: any([a, b]), percent: 1 + int(100) }),
    () => ({ kind: 'handshake', from: any([a, b]), promise: { type: 'crateHonest', crateOf: crate() } }),
    () => ({ kind: 'handshake', from: any([a, b]), promise: { type: 'freeText', text: 'trust me' } }),
  ])();
  const terms = (a: string, b: string) => Array.from({ length: 1 + int(3) }, () => term(a, b));
  const waiting = s.deals.filter((d) => d.status === 'open' && d.parties.includes(me) && d.offeredBy !== me);
  const deal = waiting.length && rng() < 0.8 ? any(waiting)
    : s.deals.length ? any(s.deals.slice(-8)) : { id: 'x', version: 1, parties: [me, me] };
  const ref = { dealId: deal.id, version: rng() < 0.9 ? deal.version : deal.version + 1 };
  const byPhase: Record<string, GameAction['type'][]> = {
    pack: ['packCrate'], deals: ['offerDeal', 'offerDeal', 'counterDeal', 'acceptDeal', 'acceptDeal', 'rejectDeal'],
    inspection: ['inspectCrate'], reveal: ['judgePromise'],
  };
  const type = rng() < 0.9 && byPhase[s.phase] ? any(byPhase[s.phase]!) : any(['setReady', 'packCrate', 'acceptDeal', 'inspectCrate'] as const);
  switch (type) {
    case 'packCrate': return { type, items: Array.from({ length: int(6) }, () => any(GOODS)), declared: any(LEGAL_GOODS) };
    case 'offerDeal': { const to = who(); return { type, to, terms: terms(me, to) }; }
    case 'counterDeal': return { type, ...ref, terms: terms(deal.parties[0]!, deal.parties[1]!) };
    case 'acceptDeal': case 'rejectDeal': return { type, ...ref };
    case 'inspectCrate': return { type, crateOf: who() };
    case 'judgePromise': return { type, dealId: deal.id, termIndex: int(3), kept: rng() < 0.5 };
    case 'setReady': return { type, ready: rng() < 0.5 };
  }
}

test('random play never breaks the books, and never mutates old states', () => {
  const seen = { accepted: 0, lapsed: 0, escrowed: 0 };
  for (let seed = 0; seed < 250; seed++) {
    const rng = makeRng(seed);
    const n = 3 + (seed % 4);
    let s = createGame({ players: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `${i}` })), seed });
    while (s.phase !== 'finished') {
      for (let i = 0; i < (s.phase === 'deals' ? 90 : 20); i++) {
        const actor = s.players[Math.floor(rng() * n)]!.id;
        const action = randomAction(s, actor, rng);
        expect(GameActionSchema.safeParse(action).success).toBe(true);
        const frozen = i === 0 ? JSON.stringify(s) : null;
        const before = s;
        const r = applyAction(s, actor, action);
        if (frozen) expect(JSON.stringify(before)).toBe(frozen);
        if (r.ok) s = r.state;
      }
      checkInvariants(s);
      for (const p of s.players) viewFor(s, p.id);
      s = advancePhase(s);
      checkInvariants(s);
    }
    for (const d of s.deals) {
      expect(d.status).not.toBe('open');
      if (d.status === 'accepted') {
        seen.accepted++;
        expect(d.outcomes).not.toContain(null);
        if (d.terms.some((t) => t.kind === 'coinsIf')) seen.escrowed++;
      }
      if (d.status === 'lapsed') seen.lapsed++;
    }
  }
  // Proves the random players actually reached the interesting cases.
  expect(Math.min(seen.accepted, seen.lapsed, seen.escrowed), JSON.stringify(seen)).toBeGreaterThan(20);
}, 60_000);

describe('message shapes', () => {
  const bad: unknown[] = [
    null, 'hi', {}, { type: 'nope' },
    { type: 'action', requestId: 1, action: { type: 'packCrate', items: ['gold'], declared: 'tea' } },
    { type: 'action', requestId: 1, action: { type: 'packCrate', items: ['tea'], declared: 'gems' } },
    { type: 'action', requestId: 1, action: { type: 'offerDeal', to: 'b', terms: [{ kind: 'coinsNow', from: 'a', amount: -5 }] } },
    { type: 'action', requestId: 1, action: { type: 'offerDeal', to: 'b', terms: [{ kind: 'coinsNow', from: 'a', amount: 1.5 }] } },
    { type: 'action', requestId: 1, action: { type: 'offerDeal', to: 'b', terms: [{ kind: 'coinsNow', from: 'a', amount: Infinity }] } },
    { type: 'action', requestId: 1, action: { type: 'offerDeal', to: 'b', terms: [{ kind: 'salesShare', from: 'a', percent: 101 }] } },
    { type: 'action', requestId: 1, action: { type: 'setReady', ready: true, playerId: 'someone-else' } },
    { type: 'chat', to: null, text: '   ' },
    { type: 'chat', to: null, text: 'x'.repeat(201) },
  ];
  test.each(bad.map((b) => [JSON.stringify(b), b]))('rejects %s', (_, message) => {
    expect(ClientMessageSchema.safeParse(message).success).toBe(false);
  });
});

test('no strategy runs away with the game', () => {
  const { merchant, officer, combo } = mixedTables(150, BALANCE);
  for (const [name, t] of [...merchant, ...officer, ...combo]) {
    expect(t.won / t.fair, name).toBeLessThan(1.6);
  }
}, 60_000);
