import { describe, expect, it } from 'vitest';
import { advancePhase, applyAction, createGame, merchantIds, viewFor } from '@black-market/rules';
import type { GameAction, GameState, Good, LegalGood, Phase, PlayerId } from '@black-market/shared';
import { diffViews, settledState } from './cues.ts';
import type { Cue } from './cues.ts';

const players = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() }));
const act = (state: GameState, id: PlayerId, action: GameAction) => {
  const result = applyAction(state, id, action);
  if (!result.ok) throw new Error(result.error.message);
  return result.state;
};

/** Plays forward from `state` to `phase`, packing: first merchant smuggles gems, the others are honest. */
function to(state: GameState, phase: Phase): GameState {
  let s = state;
  do {
    if (s.phase === 'pack') {
      merchantIds(s).forEach((id, i) => {
        const items: Good[] = i === 0 ? ['tea', 'gems'] : ['cloth', 'cloth'];
        s = act(s, id, { type: 'packCrate', items, declared: (i === 0 ? 'tea' : 'cloth') as LegalGood });
      });
    }
    s = advancePhase(s);
  } while (s.phase !== phase);
  return s;
}
const start = () => createGame({ players, seed: 3 });
const inspect = (s: GameState, nth: number) => act(s, s.officerId, { type: 'inspectCrate', crateOf: merchantIds(s)[nth]! });
const deal = (s: GameState, from: PlayerId, other: PlayerId) => {
  const offered = act(s, from, { type: 'offerDeal', to: other, terms: [{ kind: 'coinsNow', from, amount: 1 }] });
  const d = offered.deals.at(-1)!;
  return act(offered, other, { type: 'acceptDeal', dealId: d.id, version: d.version });
};

function cuesBetween(before: GameState, after: GameState, viewer = 'a'): Cue[] {
  const change = diffViews(viewFor(before, viewer), viewFor(after, viewer));
  if (change.snap) throw new Error('expected cues, got a snap');
  return change.cues;
}
const kinds = (cues: Cue[]) => cues.map((c) => c.kind);

describe('diffViews', () => {
  it('snaps without replaying when joining mid-game', () => {
    const s = to(inspect(to(start(), 'inspection'), 0), 'reveal');
    expect(diffViews(null, viewFor(s, 'a'))).toEqual({ snap: true, rebuild: true });
  });

  it('gives no cues when nothing visible changed', () => {
    const s = to(start(), 'deals');
    expect(cuesBetween(s, act(s, 'a', { type: 'setReady', ready: true }))).toEqual([]);
  });

  it('follows a full round in order', () => {
    const market = start();
    const pack = to(market, 'pack');
    const deals = to(pack, 'deals');
    const inspection = to(deals, 'inspection');
    const opened = inspect(inspection, 0);
    const reveal = to(opened, 'reveal');
    const next = to(reveal, 'market');
    expect(kinds(cuesBetween(market, pack))).toEqual(['phase']);
    expect(kinds(cuesBetween(pack, deals))).toEqual(['seal', 'phase']);
    expect(kinds(cuesBetween(deals, inspection))).toEqual(['phase']);
    expect(cuesBetween(inspection, opened)).toEqual([
      { kind: 'open', id: merchantIds(opened)[0], items: ['tea', 'gems'], declared: 'tea', honest: false },
    ]);
    expect(kinds(cuesBetween(opened, reveal))).toEqual(['phase', 'coins', 'depart']);
    expect(cuesBetween(reveal, next)[0]).toEqual({ kind: 'round', officerId: next.officerId });
  });

  it('plays fines towards the officer and honest payouts away from them', () => {
    const s = inspect(inspect(to(start(), 'inspection'), 0), 1);
    const [cheat, honest] = merchantIds(s);
    const coins = cuesBetween(s, to(s, 'reveal')).find((c) => c.kind === 'coins');
    expect(coins).toEqual({ kind: 'coins', transfers: [
      { from: cheat, to: s.officerId, amount: 6 }, { from: s.officerId, to: honest, amount: 4 },
    ] });
  });

  it('still opens crates when updates are missed between the opening and the reveal', () => {
    const s = to(start(), 'inspection');
    expect(kinds(cuesBetween(s, to(inspect(s, 0), 'reveal')))).toEqual(['open', 'phase', 'coins', 'depart']);
  });

  it('snaps after a long absence, and when a new game starts', () => {
    const market = start();
    const reveal = to(market, 'reveal');
    expect(diffViews(viewFor(market, 'a'), viewFor(reveal, 'a'))).toEqual({ snap: true, rebuild: false });
    expect(diffViews(viewFor(reveal, 'a'), viewFor(market, 'a'))).toEqual({ snap: true, rebuild: false });
    const others = createGame({ players: players.slice(0, 3), seed: 1 });
    expect(diffViews(viewFor(reveal, 'a'), viewFor(others, 'a'))).toEqual({ snap: true, rebuild: true });
  });

  it('shows one spark per deal, even repeats between the same two players', () => {
    const s = to(start(), 'deals');
    const one = deal(s, 'a', 'b');
    const two = deal(one, 'b', 'a');
    expect(kinds(cuesBetween(s, one, 'c'))).toEqual(['deal']);
    expect(kinds(cuesBetween(one, two, 'c'))).toEqual(['deal']);
    expect(kinds(cuesBetween(s, two, 'c'))).toEqual(['deal', 'deal']);
  });

  it('only celebrates at the end, though the whole hidden log appears and shifts every seq', () => {
    let s = start();
    for (let i = 1; i < s.totalRounds; i++) s = to(to(s, 'reveal'), 'market');
    s = to(inspect(to(deal(to(s, 'deals'), 'a', 'b'), 'inspection'), 0), 'reveal');
    const end = advancePhase(s);
    expect(end.phase).toBe('finished');
    expect(viewFor(end, 'c').log.length).toBeGreaterThan(viewFor(s, 'c').log.length + 1);
    expect(kinds(cuesBetween(s, end, 'c'))).toEqual(['phase', 'finish']);
  });
});

describe('secrets', () => {
  it('treats your own unopened crate like anyone else\'s', () => {
    let packing = to(start(), 'pack');
    const me = merchantIds(packing)[0]!;
    packing = act(packing, me, { type: 'packCrate', items: ['gems'], declared: 'tea' });
    expect(settledState(viewFor(packing, me)).crates).toEqual({});
    const sealed = settledState(viewFor(to(start(), 'deals'), me)).crates[me];
    expect(sealed).toEqual({ place: 'yard', count: 2, declared: 'tea', items: null, honest: null });
  });

  it('never carries the contents of a shut crate, even once the game is over', () => {
    let s = start();
    for (let i = 1; i < s.totalRounds; i++) s = to(to(s, 'reveal'), 'market');
    const end = advancePhase(to(s, 'reveal'));
    expect(viewFor(end, 'a').players.some((p) => p.crate?.items)).toBe(true);
    for (const crate of Object.values(settledState(viewFor(end, 'a')).crates)) {
      expect(crate).toMatchObject({ place: 'shipped', items: null, honest: null });
    }
  });
});
