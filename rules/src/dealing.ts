import { LIMITS } from '@black-market/shared';
import type {
  ActionError, BindingTerm, Deal, DealTerm, DealView, GameState, HandshakeTerm, PlayerId,
} from '@black-market/shared';
import { inspectionsAllowed, isContraband, isHonest } from './economy.ts';

export const otherParty = (deal: Pick<Deal, 'parties'>, id: PlayerId): PlayerId =>
  deal.parties[0] === id ? deal.parties[1] : deal.parties[0];

/** Coins a player must hand over or lock the moment these terms are accepted. */
export const coinsNeeded = (terms: readonly DealTerm[], from: PlayerId) =>
  terms.reduce(
    (sum, t) => sum + (t.from === from && (t.kind === 'coinsNow' || t.kind === 'coinsIf') ? t.amount : 0),
    0,
  );

const shareIn = (terms: readonly DealTerm[], from: PlayerId) =>
  terms.reduce((sum, t) => sum + (t.kind === 'salesShare' && t.from === from ? t.percent : 0), 0);

export const acceptedThisRound = (state: GameState) =>
  state.deals.filter((d) => d.round === state.round && d.status === 'accepted');

export const promisedShare = (state: GameState, from: PlayerId) =>
  acceptedThisRound(state).reduce((sum, d) => sum + shareIn(d.terms, from), 0);

/** A promise that costs the officer all their coins if they break it. */
export const isInspectionPromise = (t: DealTerm) =>
  t.kind === 'handshake' && (t.promise.type === 'willInspect' || t.promise.type === 'wontInspect');

/** Crates the officer has promised to open, and to leave shut. Works on a state or a view. */
export function inspectionPromises(
  { deals, round }: { deals: readonly (Deal | DealView)[]; round: number },
  extra: readonly DealTerm[] = [],
) {
  const open = new Set<PlayerId>(), leave = new Set<PlayerId>();
  const agreed = deals.filter((d) => d.round === round && d.status === 'accepted').flatMap((d) => d.terms);
  for (const t of [...agreed, ...extra]) {
    if (t.kind !== 'handshake') continue;
    if (t.promise.type === 'willInspect') open.add(t.promise.crateOf);
    if (t.promise.type === 'wontInspect') leave.add(t.promise.crateOf);
  }
  return { open, leave };
}

/** Breaking one costs everything, so nobody may be held to promises that cannot all be kept. */
export function canKeepPromises(state: GameState, id: PlayerId, terms: readonly DealTerm[]): boolean {
  if (id !== state.officerId || !terms.some(isInspectionPromise)) return true;
  const { open, leave } = inspectionPromises(state, terms);
  return open.size <= inspectionsAllowed(state) && ![...open].some((crate) => leave.has(crate));
}

/** Can this player meet their own side of these terms right now? */
export function canHonour(state: GameState, id: PlayerId, terms: readonly DealTerm[]): boolean {
  const player = state.players.find((p) => p.id === id)!;
  return (
    coinsNeeded(terms, id) <= player.coins &&
    promisedShare(state, id) + shareIn(terms, id) <= 100 &&
    canKeepPromises(state, id, terms)
  );
}

const invalid = (message: string): ActionError => ({ code: 'invalid', message });

/** Checks that terms make sense. Never reports on the other party's money. */
export function checkTerms(
  state: GameState,
  terms: readonly DealTerm[],
  parties: readonly [PlayerId, PlayerId],
): ActionError | null {
  if (terms.length === 0 || terms.length > LIMITS.termsPerDeal) {
    return invalid(`A deal needs 1 to ${LIMITS.termsPerDeal} terms.`);
  }
  for (const term of terms) {
    if (!parties.includes(term.from)) return invalid('Every term must come from one of the two players.');
    const crateOf =
      term.kind === 'coinsIf' ? term.crateOf
      : term.kind === 'handshake' && 'crateOf' in term.promise ? term.promise.crateOf
      : null;
    if (crateOf !== null && !Object.hasOwn(state.crates, crateOf)) {
      return invalid('That player has no crate this round.');
    }
    if (term.kind === 'salesShare' && !Object.hasOwn(state.crates, term.from)) {
      return invalid('Only a merchant with a crate can promise a share of sales.');
    }
    if (
      term.kind === 'handshake' &&
      (term.promise.type === 'willInspect' || term.promise.type === 'wontInspect') &&
      term.from !== state.officerId
    ) {
      return invalid('Only the officer can promise what gets inspected.');
    }
  }
  return null;
}

export const isTriggered = (state: GameState, term: Extract<BindingTerm, { kind: 'coinsIf' }>) =>
  state.opened.includes(term.crateOf) === (term.condition === 'inspected');

/** Was the promise kept, or the claim true? Null means only the recipient can say. */
export function judgeHandshake(state: GameState, term: HandshakeTerm): boolean | null {
  const p = term.promise;
  switch (p.type) {
    case 'willInspect': return state.opened.includes(p.crateOf);
    case 'wontInspect': return !state.opened.includes(p.crateOf);
    case 'crateHonest': return isHonest(state.crates[p.crateOf]!);
    case 'crateHasContraband': return state.crates[p.crateOf]!.items.some(isContraband);
    case 'freeText': return null;
  }
}
