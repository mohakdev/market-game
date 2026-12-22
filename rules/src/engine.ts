import {
  CONTRABAND_GOODS, BALANCE, GOODS, LIMITS,
} from '@black-market/shared';
import type {
  ActionError, ActionErrorCode, Balance, Deal, GameAction, GameEvent, GameState, Good, LogEntry,
  PlayerId, PlayerState, TermOutcome,
} from '@black-market/shared';
import {
  acceptedThisRound, canHonour, canKeepPromises, checkTerms, coinsNeeded, isInspectionPromise, isTriggered,
  judgeHandshake, otherParty,
} from './dealing.ts';
import {
  countOf, crateCost, declaredItems, fineFor, inspectionsAllowed, isContraband, isHonest, nextPrices, saleValue,
  splitPayment, stockFor, undeclaredItems,
} from './economy.ts';
import { makeRng, shuffled } from './rng.ts';

export type ActionResult =
  /** `error` is set when the move changed something but the player must still be told it failed. */
  | { ok: true; state: GameState; error?: ActionError }
  | { ok: false; error: ActionError };

export interface NewGame {
  players: { id: PlayerId; name: string }[];
  seed: number;
  balance?: Balance;
}

export function createGame({ players, seed, balance = BALANCE }: NewGame): GameState {
  if (players.length < balance.minPlayers || players.length > balance.maxPlayers) {
    throw new Error(`Need ${balance.minPlayers}-${balance.maxPlayers} players, got ${players.length}`);
  }
  if (new Set(players.map((p) => p.id)).size !== players.length) throw new Error('Duplicate player id');

  const order = shuffled(players, makeRng(seed));
  const state: GameState = {
    balance,
    players: order.map((p) => ({ id: p.id, name: p.name, coins: balance.startingCoins, publicCoins: balance.startingCoins })),
    round: 0,
    totalRounds: balance.rounds[players.length]!,
    phase: 'market',
    officerId: order[0]!.id,
    pricePct: Object.fromEntries(GOODS.map((g) => [g, balance.price.startPct[isContraband(g) ? 'contraband' : 'legal']])) as Record<Good, number>,
    stockStart: { gems: 0, relics: 0 },
    stockLeft: { gems: 0, relics: 0 },
    crates: {},
    opened: [],
    ready: [],
    deals: [],
    offersMade: {},
    contrabandBuys: {},
    log: [],
    bankIssued: 0,
  };
  startRound(state);
  return state;
}

/** Copies everything the engine mutates. Log entries and deal terms are never edited in place. */
const copy = (s: GameState): GameState => ({
  ...s,
  players: s.players.map((p) => ({ ...p })),
  stockLeft: { ...s.stockLeft },
  crates: { ...s.crates },
  opened: [...s.opened],
  ready: [...s.ready],
  offersMade: { ...s.offersMade },
  contrabandBuys: { ...s.contrabandBuys },
  deals: s.deals.map((d) => ({ ...d, outcomes: [...d.outcomes] })),
  log: [...s.log],
});

function record(state: GameState, visibleTo: LogEntry['visibleTo'], event: GameEvent) {
  state.log.push({ ...event, seq: state.log.length, round: state.round, phase: state.phase, visibleTo });
}

const playerIn = (state: GameState, id: PlayerId): PlayerState => state.players.find((p) => p.id === id)!;

export const merchantIds = (state: Pick<GameState, 'players' | 'officerId'>) =>
  state.players.filter((p) => p.id !== state.officerId).map((p) => p.id);

/** Whose readiness ends the current phase early. */
export function waitingOn(state: GameState): PlayerId[] {
  const needed =
    state.phase === 'finished' ? []
    : state.phase === 'pack' ? merchantIds(state)
    : state.phase === 'inspection' ? [state.officerId]
    : state.players.map((p) => p.id);
  return needed.filter((id) => !state.ready.includes(id));
}

export const everyoneReady = (state: GameState) =>
  state.phase !== 'finished' && waitingOn(state).length === 0;

// ---------------------------------------------------------------- actions

class Rejected extends Error {
  code: ActionErrorCode;
  constructor(code: ActionErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
const reject = (code: ActionErrorCode, message: string): never => {
  throw new Rejected(code, message);
};

/** Applies one already shape-checked action. The input state is never changed. */
export function applyAction(state: GameState, playerId: PlayerId, action: GameAction): ActionResult {
  const next = copy(state);
  try {
    if (!next.players.some((p) => p.id === playerId)) reject('not_allowed', 'You are not in this game.');
    const error = perform(next, playerId, action);
    return error ? { ok: true, state: next, error } : { ok: true, state: next };
  } catch (e) {
    if (e instanceof Rejected) return { ok: false, error: { code: e.code, message: e.message } };
    throw e;
  }
}

function perform(state: GameState, me: PlayerId, action: GameAction): ActionError | void {
  switch (action.type) {
    case 'packCrate': return packCrate(state, me, action.items, action.declared);
    case 'setReady': {
      if (state.phase === 'finished') reject('wrong_phase', 'The game is over.');
      state.ready = state.ready.filter((id) => id !== me);
      if (action.ready) state.ready.push(me);
      return;
    }
    case 'offerDeal': return offerDeal(state, me, action);
    case 'counterDeal': return counterDeal(state, me, action);
    case 'acceptDeal': return acceptDeal(state, me, action);
    case 'rejectDeal': return rejectDeal(state, me, action);
    case 'inspectCrate': return inspectCrate(state, me, action.crateOf);
    case 'judgePromise': return judgePromise(state, me, action);
  }
}

function packCrate(state: GameState, me: PlayerId, items: Good[], declared: Extract<GameAction, { type: 'packCrate' }>['declared']) {
  if (state.phase !== 'pack') reject('wrong_phase', 'Crates can only be packed in the Pack phase.');
  if (me === state.officerId) reject('not_allowed', 'The officer does not pack a crate.');
  if (items.length > state.balance.crateSize) reject('invalid', `A crate holds ${state.balance.crateSize} items.`);

  const player = playerIn(state, me);
  const before = state.crates[me]?.items ?? [];
  for (const good of CONTRABAND_GOODS) {
    const extra = countOf(items, good) - countOf(before, good);
    if (extra > state.stockLeft[good]) reject('sold_out', `Not enough ${good} left in port.`);
  }
  if (CONTRABAND_GOODS.some((good) => countOf(items, good) > countOf(before, good))) {
    const buys = (state.contrabandBuys[me] ?? 0) + 1;
    if (buys > LIMITS.contrabandBuysPerRound) reject('limit_reached', 'You have swapped contraband too often this round.');
    state.contrabandBuys[me] = buys;
  }
  const extraCost = crateCost(state.balance, items) - crateCost(state.balance, before);
  if (extraCost > player.coins) reject('cannot_afford', 'You cannot afford that crate.');

  for (const good of CONTRABAND_GOODS) state.stockLeft[good] -= countOf(items, good) - countOf(before, good);
  player.coins -= extraCost;
  state.bankIssued -= extraCost;
  if (items.length > 0) state.crates[me] = { items: [...items], declared };
  else delete state.crates[me];
  state.ready = state.ready.filter((id) => id !== me);
}

const requireDeals = (state: GameState) => {
  if (state.phase !== 'deals') reject('wrong_phase', 'Deals can only be made in the Deals phase.');
};

/** Finds an open deal at exactly this version. */
function openDeal(state: GameState, me: PlayerId, ref: { dealId: string; version: number }): Deal {
  requireDeals(state);
  const deal = state.deals.find((d) => d.id === ref.dealId && d.parties.includes(me));
  if (!deal) return reject('unknown_target', 'No such deal.');
  if (deal.status !== 'open') reject('stale_offer', GONE);
  if (deal.version !== ref.version) reject('stale_offer', 'That offer has changed. Check the new terms.');
  return deal;
}

function requireOwnSide(state: GameState, me: PlayerId, terms: Deal['terms']) {
  if (!canKeepPromises(state, me, terms)) {
    reject('invalid', 'You could not keep all your promises about which crates to open.');
  }
  if (!canHonour(state, me, terms)) {
    reject('cannot_afford', 'You do not have the coins or sales share for your side of that deal.');
  }
}

/** Numbered per pair: a global counter would tell players how many deals others are making. */
function dealId(state: GameState, a: PlayerId, b: PlayerId) {
  const between = state.deals.filter((d) => d.parties.includes(a) && d.parties.includes(b)).length;
  return `${[a, b].sort().join('~')}~${between + 1}`;
}

function countOffer(state: GameState, me: PlayerId) {
  const made = (state.offersMade[me] ?? 0) + 1;
  if (made > LIMITS.offersPerRound) reject('limit_reached', 'You have made too many offers this round.');
  state.offersMade[me] = made;
}

const GONE = 'That offer is no longer available.';

function offerDeal(state: GameState, me: PlayerId, { to, terms }: Extract<GameAction, { type: 'offerDeal' }>) {
  requireDeals(state);
  if (to === me || !state.players.some((p) => p.id === to)) reject('unknown_target', 'Pick another player.');
  const parties: [PlayerId, PlayerId] = [me, to];
  const open = state.deals.filter((d) => d.status === 'open' && d.parties.includes(me) && d.parties.includes(to));
  if (open.length >= LIMITS.openDealsPerPair) reject('limit_reached', 'Settle an open offer with this player first.');
  const problem = checkTerms(state, terms, parties);
  if (problem) reject(problem.code, problem.message);
  requireOwnSide(state, me, terms);

  countOffer(state, me);
  const deal: Deal = {
    id: dealId(state, me, to), round: state.round, parties, version: 1, offeredBy: me,
    terms, status: 'open', outcomes: terms.map(() => null),
  };
  state.deals.push(deal);
  record(state, parties, { type: 'dealOffered', dealId: deal.id, by: me, to, terms, version: 1 });
}

function counterDeal(state: GameState, me: PlayerId, action: Extract<GameAction, { type: 'counterDeal' }>) {
  const deal = openDeal(state, me, action);
  if (deal.offeredBy === me) reject('not_allowed', 'Wait for an answer, or withdraw your offer.');
  const problem = checkTerms(state, action.terms, deal.parties);
  if (problem) reject(problem.code, problem.message);
  requireOwnSide(state, me, action.terms);
  countOffer(state, me);

  const to = otherParty(deal, me);
  deal.version++;
  deal.offeredBy = me;
  deal.terms = action.terms;
  deal.outcomes = action.terms.map(() => null);
  record(state, deal.parties, {
    type: 'dealOffered', dealId: deal.id, by: me, to, terms: action.terms, version: deal.version,
  });
}

function acceptDeal(state: GameState, me: PlayerId, action: Extract<GameAction, { type: 'acceptDeal' }>): ActionError | void {
  const deal = openDeal(state, me, action);
  if (deal.offeredBy === me) reject('not_allowed', 'You cannot accept your own offer.');
  requireOwnSide(state, me, deal.terms);

  const offerer = deal.offeredBy;
  if (!canHonour(state, offerer, deal.terms)) {
    // Looks exactly like a withdrawal to the accepter, so it does not reveal who is broke.
    deal.status = 'lapsed';
    record(state, [offerer], { type: 'offerLapsed', dealId: deal.id });
    record(state, [me], { type: 'dealClosed', dealId: deal.id, how: 'unavailable' });
    return { code: 'stale_offer', message: GONE };
  }

  // Take everything from both sides first, then hand over what is due now.
  for (const id of deal.parties) playerIn(state, id).coins -= coinsNeeded(deal.terms, id);
  deal.status = 'accepted';
  record(state, deal.parties, { type: 'dealAccepted', dealId: deal.id, by: me, terms: deal.terms });
  record(state, 'all', { type: 'dealMade', players: deal.parties });
  deal.terms.forEach((term, i) => {
    if (term.kind !== 'coinsNow') return;
    playerIn(state, otherParty(deal, term.from)).coins += term.amount;
    settleTerm(state, deal, i, { result: 'paid', amount: term.amount });
  });
}

function rejectDeal(state: GameState, me: PlayerId, action: Extract<GameAction, { type: 'rejectDeal' }>) {
  const deal = openDeal(state, me, action);
  if (deal.offeredBy === me) {
    deal.status = 'withdrawn';
    record(state, deal.parties, { type: 'dealClosed', dealId: deal.id, how: 'unavailable' });
  } else {
    deal.status = 'rejected';
    record(state, deal.parties, { type: 'dealClosed', dealId: deal.id, how: 'rejected' });
  }
}

function inspectCrate(state: GameState, me: PlayerId, crateOf: PlayerId) {
  if (state.phase !== 'inspection') reject('wrong_phase', 'Crates can only be opened during Inspection.');
  if (me !== state.officerId) reject('not_allowed', 'Only the officer can open crates.');
  if (!Object.hasOwn(state.crates, crateOf)) reject('unknown_target', 'That player has no crate.');
  if (state.opened.includes(crateOf)) reject('invalid', 'That crate is already open.');
  if (state.opened.length >= inspectionsAllowed(state)) reject('limit_reached', 'No inspections left this round.');

  const crate = state.crates[crateOf]!;
  state.opened.push(crateOf);
  record(state, 'all', { type: 'crateOpened', merchantId: crateOf, ...crate, honest: isHonest(crate) });
}

function judgePromise(state: GameState, me: PlayerId, action: Extract<GameAction, { type: 'judgePromise' }>) {
  const deal = state.deals.find((d) => d.id === action.dealId && d.parties.includes(me));
  const term = deal?.terms[action.termIndex];
  if (!deal || deal.status !== 'accepted' || !term) return reject('unknown_target', 'No such promise.');
  if (term.kind !== 'handshake' || term.promise.type !== 'freeText') {
    return reject('invalid', 'Only written promises need judging.');
  }
  if (term.from === me) reject('not_allowed', 'Only the player who was promised can judge.');
  const outcome = deal.outcomes[action.termIndex];
  if (!outcome) reject('wrong_phase', 'Judge promises after Inspection.');
  if (outcome?.result !== 'unjudged') reject('invalid', 'You already judged that promise.');
  settleTerm(state, deal, action.termIndex, { result: action.kept ? 'kept' : 'broken' });
}

// ---------------------------------------------------------------- phases

/** Moves to the next phase. The server calls this when the timer ends or everyone is ready. */
export function advancePhase(current: GameState): GameState {
  const state = copy(current);
  switch (state.phase) {
    case 'market':
      enter(state, 'pack');
      break;
    case 'pack':
      for (const id of merchantIds(state)) {
        const crate = state.crates[id];
        if (crate) {
          record(state, 'all', {
            type: 'crateSealed', merchantId: id, count: crate.items.length, declared: crate.declared,
          });
        }
      }
      enter(state, 'deals');
      break;
    case 'deals':
      for (const deal of state.deals) {
        if (deal.status !== 'open') continue;
        deal.status = 'expired';
        record(state, deal.parties, { type: 'dealClosed', dealId: deal.id, how: 'expired' });
      }
      enter(state, 'inspection');
      break;
    case 'inspection':
      settleRound(state);
      enter(state, 'reveal');
      break;
    case 'reveal':
      if (state.round >= state.totalRounds) finish(state);
      else startRound(state);
      break;
    case 'finished':
      break;
  }
  return state;
}

function enter(state: GameState, phase: GameState['phase']) {
  state.phase = phase;
  state.ready = [];
}

const publishCoins = (state: GameState) => {
  for (const p of state.players) p.publicCoins = p.coins;
};

function startRound(state: GameState) {
  state.round++;
  enter(state, 'market');
  const officer = state.players[(state.round - 1) % state.players.length]!;
  state.officerId = officer.id;
  state.crates = {};
  state.offersMade = {};
  state.contrabandBuys = {};
  state.opened = [];
  state.stockStart = stockFor(state.balance, state.players.length - 1);
  state.stockLeft = { ...state.stockStart };
  officer.coins += state.balance.officer.wage;
  state.bankIssued += state.balance.officer.wage;
  publishCoins(state);
  record(state, 'all', { type: 'roundStarted', officerId: officer.id, wage: state.balance.officer.wage });
}

/** A claim about a crate that stayed shut must not be confirmed or denied until the game ends. */
function settleTerm(state: GameState, deal: Deal, termIndex: number, outcome: TermOutcome) {
  deal.outcomes[termIndex] = outcome;
  record(state, isSecretClaim(state, deal, termIndex) ? [] : deal.parties, {
    type: 'termSettled', dealId: deal.id, termIndex, outcome,
  });
}

/** True for a claim about contents that were never publicly shown. */
export function isSecretClaim(state: GameState, deal: Deal, termIndex: number): boolean {
  const term = deal.terms[termIndex]!;
  if (term.kind !== 'handshake') return false;
  const p = term.promise;
  if (p.type !== 'crateHonest' && p.type !== 'crateHasContraband') return false;
  return !state.log.some((e) => e.type === 'crateOpened' && e.round === deal.round && e.merchantId === p.crateOf);
}

/** Order matters: escrow, then fines, then honest payouts, then sales, then sales shares, then broken promises. */
function settleRound(state: GameState) {
  const { balance } = state;
  const officer = playerIn(state, state.officerId);
  const deals = acceptedThisRound(state);

  // 1. Escrow first, so coins cannot hide from a fine.
  for (const deal of deals) {
    deal.terms.forEach((term, i) => {
      if (term.kind !== 'coinsIf') return;
      const paid = isTriggered(state, term);
      playerIn(state, paid ? otherParty(deal, term.from) : term.from).coins += term.amount;
      settleTerm(state, deal, i, { result: paid ? 'paid' : 'returned', amount: term.amount });
    });
  }

  // 2. Fines.
  for (const id of state.opened) {
    const crate = state.crates[id]!;
    if (isHonest(crate)) continue;
    const merchant = playerIn(state, id);
    const seized = undeclaredItems(crate);
    const due = fineFor(balance, seized);
    const paid = Math.min(due, merchant.coins);
    merchant.coins -= paid;
    officer.coins += paid;
    record(state, 'all', { type: 'finePaid', merchantId: id, officerId: officer.id, due, paid, seized });
  }

  // 3. Compensation for honest crates, shared fairly if the officer runs short.
  const owed = state.opened
    .filter((id) => isHonest(state.crates[id]!))
    .map((to) => ({ to, due: state.crates[to]!.items.length * balance.officer.honestPayoutPerItem }));
  for (const { to, due, paid } of splitPayment(officer.coins, owed)) {
    officer.coins -= paid;
    playerIn(state, to).coins += paid;
    record(state, 'all', { type: 'honestPayout', merchantId: to, officerId: officer.id, due, paid });
  }

  // 4. Sales.
  const allSold: Good[] = [];
  const revenue = new Map<PlayerId, number>();
  for (const id of merchantIds(state)) {
    const crate = state.crates[id];
    if (!crate) continue;
    const opened = state.opened.includes(id);
    const items = opened ? declaredItems(crate) : crate.items;
    const earned = saleValue(balance, state.pricePct, items);
    playerIn(state, id).coins += earned;
    state.bankIssued += earned;
    revenue.set(id, earned);
    allSold.push(...items);
    record(state, [id], { type: 'goodsSold', merchantId: id, items, revenue: earned });
    record(state, [], { type: 'crateTruth', merchantId: id, ...crate, honest: isHonest(crate), opened });
  }

  // 5. Sales shares. They total at most 100%, so the seller can always pay from this round's sales.
  for (const deal of deals) {
    deal.terms.forEach((term, i) => {
      if (term.kind !== 'salesShare') return;
      const amount = Math.floor(((revenue.get(term.from) ?? 0) * term.percent) / 100);
      playerIn(state, term.from).coins -= amount;
      playerIn(state, otherParty(deal, term.from)).coins += amount;
      settleTerm(state, deal, i, { result: 'paid', amount });
    });
  }

  // 6. Handshakes. Breaking an inspection promise costs everything, this round's income included.
  let wordBroken = false;
  for (const deal of deals) {
    deal.terms.forEach((term, i) => {
      if (term.kind !== 'handshake') return;
      const verdict = judgeHandshake(state, term);
      if (verdict === false && isInspectionPromise(term)) wordBroken = true;
      settleTerm(state, deal, i, { result: verdict === null ? 'unjudged' : verdict ? 'kept' : 'broken' });
    });
  }

  if (wordBroken) {
    record(state, 'all', { type: 'wordBroken', playerId: officer.id, lost: officer.coins });
    state.bankIssued -= officer.coins;
    officer.coins = 0;
  }

  publishCoins(state);
  state.pricePct = nextPrices(balance, state.pricePct, allSold, state.players.length - 1);
  record(state, 'all', { type: 'pricesChanged', pricePct: state.pricePct });
}

function finish(state: GameState) {
  enter(state, 'finished');
  record(state, 'all', {
    type: 'gameFinished',
    winners: winnersOf(state),
    coins: Object.fromEntries(state.players.map((p) => [p.id, p.coins])),
  });
}

/** Everyone tied on the most coins shares the win. */
export function winnersOf(state: GameState): PlayerId[] {
  const best = Math.max(...state.players.map((p) => p.coins));
  return state.players.filter((p) => p.coins === best).map((p) => p.id);
}
