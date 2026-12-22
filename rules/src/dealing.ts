import { LIMITS } from '@black-market/shared';
import type {
  ActionError, BindingTerm, Deal, DealTerm, GameState, HandshakeTerm, PlayerId,
} from '@black-market/shared';
import { isContraband, isHonest } from './economy.ts';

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

/** Can this player meet their own side of these terms right now? */
export function canHonour(state: GameState, id: PlayerId, terms: readonly DealTerm[]): boolean {
  const player = state.players.find((p) => p.id === id)!;
  return (
    coinsNeeded(terms, id) <= player.coins &&
    promisedShare(state, id) + shareIn(terms, id) <= 100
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
