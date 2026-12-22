import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BALANCE } from '@black-market/shared';
import type { ActionError, Crate, DealTerm, GameState } from '@black-market/shared';
import { advancePhase, applyAction, createGame, viewFor, waitingOn } from '@black-market/rules';
import { computeAwards } from './awards.ts';
import { channelOf, unreadCounts, waitToSend } from './chat.ts';
import { bribeStarter, isStale } from './draft.ts';
import { goodsText, whoFrom } from './names.ts';
import { PackSync } from './packSync.ts';
import { crateSums, dealStakes, fullCrateKey, meIn, previousPrices, promiseWarning, promisesToJudge, roundLedger, waitingFor } from './round.ts';
import { commitment, commitmentText, describeOutcome, describeTerm, termsProblem } from './sentences.ts';
import { buildTimeline, matches } from './timeline.ts';

const who = whoFrom('a', [{ id: 'a', name: 'Ann' }, { id: 'b', name: 'Bo' }, { id: 'c', name: 'Cy' }]);
const say = (term: DealTerm) => describeTerm(who, term, ['a', 'b']);

describe('deal sentences', () => {
  it('reads from the reader’s side', () => {
    expect(say({ kind: 'coinsNow', from: 'a', amount: 1 })).toBe('You pay Bo 1 coin now.');
    expect(say({ kind: 'coinsNow', from: 'b', amount: 7 })).toBe('Bo pays you 7 coins now.');
    expect(say({ kind: 'coinsIf', from: 'b', amount: 7, crateOf: 'a', condition: 'inspected' })).toBe('If your crate is opened, Bo pays you 7 coins.');
    expect(say({ kind: 'coinsIf', from: 'a', amount: 7, crateOf: 'c', condition: 'notInspected' })).toBe("If Cy's crate stays shut, you pay Bo 7 coins.");
    expect(say({ kind: 'salesShare', from: 'b', percent: 20 })).toBe('Bo gives you 20% of their sales this round.');
  });
  it('words promises, tips and self-claims', () => {
    const shake = (from: string, promise: Extract<DealTerm, { kind: 'handshake' }>['promise']) => say({ kind: 'handshake', from, promise });
    expect(shake('b', { type: 'wontInspect', crateOf: 'a' })).toBe('Bo promises not to open your crate.');
    expect(shake('b', { type: 'crateHonest', crateOf: 'b' })).toBe('Bo says their own crate holds only what it declares.');
    expect(shake('a', { type: 'crateHasContraband', crateOf: 'c' })).toBe("You say Cy's crate has contraband in it.");
    expect(shake('b', { type: 'freeText', text: '<b>x</b>' })).toBe('Bo promises: “<b>x</b>”');
  });
  it('separates unknown tips from promises awaiting judgement', () => {
    const tip: DealTerm = { kind: 'handshake', from: 'b', promise: { type: 'crateHonest', crateOf: 'c' } };
    const text: DealTerm = { kind: 'handshake', from: 'b', promise: { type: 'freeText', text: 'x' } };
    expect(describeOutcome(who, tip, { result: 'unjudged' })?.text).toBe('Not known yet');
    expect(describeOutcome(who, text, { result: 'unjudged' })?.text).toBe('Not judged yet');
    expect(describeOutcome(who, tip, { result: 'broken' })?.text).toBe('False');
  });
  it('adds up what you commit and catches what you cannot', () => {
    const terms: DealTerm[] = [
      { kind: 'coinsNow', from: 'a', amount: 4 },
      { kind: 'coinsIf', from: 'a', amount: 10, crateOf: 'a', condition: 'notInspected' },
      { kind: 'coinsNow', from: 'b', amount: 99 },
    ];
    expect(commitment(terms, 'a')).toEqual({ now: 4, locked: 10, percent: 0 });
    expect(commitmentText(terms, 'a')).toBe('You will pay 4 coins now and lock 10 coins until the round is settled.');
    expect(termsProblem(terms, { you: 'a', coins: 13, promisedPct: 0 })).toContain('14 coins');
    expect(termsProblem(terms, { you: 'a', coins: 14, promisedPct: 0 })).toBeNull();
    expect(termsProblem([], { you: 'a', coins: 14, promisedPct: 0 })).toBeTruthy();
    expect(termsProblem([{ kind: 'salesShare', from: 'a', percent: 50 }], { you: 'a', coins: 0, promisedPct: 60 })).toContain('60%');
  });
});

describe('crate sums', () => {
  const pricePct = { tea: 100, cloth: 100, spice: 100, gems: 120, relics: 120 };
  it('matches the engine’s rounding and fines', () => {
    const s = crateSums({ balance: BALANCE, pricePct }, ['gems', 'cloth', 'cloth'], 'cloth');
    expect(s).toMatchObject({ cost: 11, revenue: 24, fine: 6, revenueIfOpened: 10, payoutIfOpened: 0, honest: false });
  });
  it('pays out for an honest crate', () => {
    expect(crateSums({ balance: BALANCE, pricePct }, ['tea', 'tea'], 'tea')).toMatchObject({ fine: 0, payoutIfOpened: 4, honest: true });
  });
  it('names goods', () => expect(goodsText(['gems', 'tea', 'tea'])).toBe('1 Gem, 2 Tea'));
});

/** One full three-player game: a smuggles and bribes, the officer takes it and opens the crate anyway. */
function playOut() {
  let g: GameState = createGame({ players: ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase() })), seed: 1 });
  const act = (id: string, action: Parameters<typeof applyAction>[2]) => {
    const r = applyAction(g, id, action);
    if (!r.ok) throw new Error(r.error.message);
    g = r.state;
  };
  const officer = g.officerId;
  const [cheat, other] = g.players.map((p) => p.id).filter((id) => id !== officer) as [string, string];
  g = advancePhase(g);
  act(cheat, { type: 'packCrate', items: ['relics', 'tea'], declared: 'tea' });
  g = advancePhase(g);
  const starter = bribeStarter(viewFor(g, cheat), officer)!;
  act(cheat, { type: 'offerDeal', to: officer, terms: [...starter, { kind: 'coinsNow', from: cheat, amount: 5 }, { kind: 'handshake', from: officer, promise: { type: 'freeText', text: 'word' } }] });
  const deal = g.deals[0]!;
  const draft = { to: officer, terms: deal.terms, counters: { dealId: deal.id, version: 1 } };
  const staleBefore = isStale(viewFor(g, officer), draft);
  act(officer, { type: 'acceptDeal', dealId: deal.id, version: 1 });
  const staleAfter = isStale(viewFor(g, officer), draft);
  g = advancePhase(g);
  const stakes = dealStakes(viewFor(g, officer), cheat);
  const warnings = [null, cheat].map((id) => promiseWarning(viewFor(g, officer), id, (x) => x));
  act(officer, { type: 'inspectCrate', crateOf: cheat });
  g = advancePhase(g);
  const reveal = g;
  while (g.phase !== 'finished') g = advancePhase(g);
  return { reveal, end: g, officer, cheat, other, staleBefore, staleAfter, stakes, warnings };
}

describe('full crates', () => {
  let game: GameState;
  const tea = (n: number): Crate => ({ items: Array(n).fill('tea'), declared: 'tea' });
  beforeEach(() => {
    game = advancePhase(createGame({ players: ['a', 'b', 'c'].map((id) => ({ id, name: id })), seed: 1 }));
  });
  const merchant = () => game.players.find((p) => p.id !== game.officerId)!.id;

  it('can be readied only by a merchant with every slot filled', () => {
    const view = viewFor(game, merchant());
    expect(fullCrateKey(view, tea(4), null)).toBeNull();
    expect(fullCrateKey(view, tea(5), null)).not.toBeNull();
    expect(fullCrateKey(view, tea(5), 'Sold out')).toBeNull();
    expect(fullCrateKey(viewFor(game, game.officerId), tea(5), null)).toBeNull();
    expect(fullCrateKey(viewFor(advancePhase(game), merchant()), tea(5), null)).toBeNull();
  });

  it('counts a new declaration as a change, and stops once ready', () => {
    const me = merchant();
    const view = viewFor(game, me);
    expect(fullCrateKey(view, { ...tea(5), declared: 'cloth' }, null)).not.toBe(fullCrateKey(view, tea(5), null));
    const result = applyAction(game, me, { type: 'setReady', ready: true });
    if (!result.ok) throw new Error(result.error.message);
    expect(fullCrateKey(viewFor(result.state, me), tea(5), null)).toBeNull();
  });
});

describe('a finished round', () => {
  const { reveal, end, officer, cheat, other, staleBefore, staleAfter, stakes, warnings } = playOut();
  it('ledger equals the real change in coins', () => {
    for (const id of [officer, cheat, other]) {
      const view = viewFor(reveal, id);
      const total = roundLedger(view, (x) => x).reduce((n, l) => n + l.amount, 0);
      expect(BALANCE.startingCoins + total).toBe(meIn(view).coins);
    }
  });
  it('spots a stale counter and the officer’s stakes', () => {
    expect([staleBefore, staleAfter]).toEqual([false, true]);
    expect(stakes).toEqual({ opened: 0, shut: 10 });
  });
  it('warns the officer before they break their word, and shows what it cost', () => {
    expect(warnings).toEqual([null, `You promised not to open ${cheat}'s crate. If you do, you lose all your coins.`]);
    const view = viewFor(reveal, officer);
    expect(meIn(view).coins).toBe(0);
    expect(roundLedger(view, (x) => x).at(-1)).toEqual({ label: 'Broke your word: all coins to the port', amount: -73 });
  });
  it('asks only the promised player to judge', () => {
    expect(promisesToJudge(viewFor(reveal, cheat))).toHaveLength(1);
    expect(promisesToJudge(viewFor(reveal, officer))).toHaveLength(0);
  });
  it('compares prices with the round before', () => {
    expect(previousPrices(viewFor(reveal, cheat))).toMatchObject({ tea: 100, relics: 120 });
  });
  it('waits for the same people as the engine', () => {
    for (let g = createGame({ players: reveal.players, seed: 2 }); g.phase !== 'finished'; g = advancePhase(g)) {
      expect(waitingFor(viewFor(g, 'a'))).toEqual(waitingOn(g));
    }
  });
  it('builds the timeline with the lie, the broken promise and the bribe', () => {
    const view = viewFor(end, other);
    const rounds = buildTimeline(view);
    expect(rounds).toHaveLength(end.totalRounds);
    const [first] = rounds;
    expect(first!.idle).toEqual([other]);
    expect(first!.entries.find((e) => e.kind === 'crate')).toMatchObject({ merchantId: cheat, lie: true, opened: true, seized: ['relics'], fine: 8 });
    expect(first!.entries.find((e) => e.kind === 'deal')).toMatchObject({ lie: true, bribe: 5 });
    const all = rounds.flatMap((r) => r.entries);
    expect(all.filter((e) => matches(e, 'lies', null))).toHaveLength(2);
    expect(all.filter((e) => matches(e, 'deals', other))).toHaveLength(0);
  });
  it('gives awards from the data', () => {
    const awards = computeAwards(viewFor(end, other));
    expect(awards.find((a) => a.title === 'Biggest bribe')).toMatchObject({ players: [cheat], detail: `5 coins to ${officer.toUpperCase()}` });
    expect(awards.find((a) => a.title === 'Word is worth nothing')?.players).toEqual([officer]);
    expect(awards.some((a) => a.title === 'Best liar')).toBe(false);
  });
});

describe('PackSync', () => {
  const tea = (n: number): Crate => ({ items: Array(n).fill('tea'), declared: 'tea' });
  let sent: Crate[], answer: ((e: ActionError | null) => void)[], sync: PackSync;
  beforeEach(() => {
    vi.useFakeTimers();
    sent = []; answer = [];
    sync = new PackSync((c) => { sent.push(c); return new Promise((r) => answer.push(r)); }, () => {});
  });
  const tick = () => vi.advanceTimersByTimeAsync(0);

  it('sends the first edit at once and then only the newest', async () => {
    sync.edit(tea(1)); sync.edit(tea(2)); sync.edit(tea(3));
    expect(sent).toEqual([tea(1)]);
    answer[0]!(null); await tick();
    expect(sent).toEqual([tea(1), tea(3)]);
  });
  it('falls back to the server’s crate when refused, and remembers what sold out', async () => {
    sync.confirm(tea(1));
    sync.edit({ items: ['tea', 'gems'], declared: 'tea' });
    answer[0]!({ code: 'sold_out', message: 'Not enough gems left in port.' }); await tick();
    expect(sync.draft).toBeNull();
    expect(sync.error).toContain('gems');
    expect([...sync.soldOut]).toEqual(['gems']);
  });
  it('keeps what else was tapped when contraband is refused, and says the edit failed', async () => {
    sync.edit({ items: ['relics'], declared: 'tea' });
    let result: boolean | null = null;
    sync.edit({ items: ['tea', 'relics'], declared: 'tea' });
    void sync.idle().then((ok) => { result = ok; });
    answer[0]!({ code: 'sold_out', message: 'Not enough relics left in port.' }); await tick();
    expect(sent[1]).toEqual(tea(1));
    answer[1]!(null); await tick();
    expect(result).toBe(false);
    expect(sync.error).toContain('relics');
  });
  it('waits for the last edit before going idle', async () => {
    let idle = false;
    sync.edit(tea(1)); void sync.idle().then(() => { idle = true; }); sync.edit(tea(2));
    answer[0]!(null); await tick();
    expect(idle).toBe(false);
    answer[1]!(null); await tick();
    expect(idle).toBe(true);
    sync.confirm(tea(2));
    expect(sync.draft).toBeNull();
  });
});

describe('chat', () => {
  const m = (id: number, from: string, to: string | null) => ({ id, from, to, text: 'x', sentAt: 0 });
  it('sorts messages into conversations and counts unread', () => {
    expect([channelOf(m(1, 'b', null), 'a'), channelOf(m(1, 'b', 'a'), 'a'), channelOf(m(1, 'a', 'c'), 'a')]).toEqual(['public', 'b', 'c']);
    const chat = [m(1, 'b', null), m(2, 'b', 'a'), m(3, 'b', 'a'), m(4, 'a', null), m(5, 'c', null)];
    expect(unreadCounts(chat, 'a', ['c'], { b: 2 })).toEqual({ public: 1, b: 1 });
  });
  it('limits bursts', () => {
    expect(waitToSend([0, 1, 2, 3], 10)).toBe(0);
    expect(waitToSend([0, 1, 2, 3, 4], 10)).toBe(4990);
    expect(waitToSend([0, 1, 2, 3, 4], 5001)).toBe(0);
  });
});
