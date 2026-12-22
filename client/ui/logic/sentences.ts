import type { DealTerm, DealView, PlayerId, TermOutcome } from '@black-market/shared';
import { isInspectionPromise } from '@black-market/rules/dealing';
import { coinsText, object, owner, subject, verb } from './names.ts';
import type { Who } from './names.ts';

/** Enforced by the port, free to break at the cost of every coin, or only words. */
export type TermKind = 'enforced' | 'staked' | 'handshake';
export const TERM_KINDS: TermKind[] = ['enforced', 'staked', 'handshake'];
export const kindOf = (t: DealTerm): TermKind =>
  t.kind !== 'handshake' ? 'enforced' : isInspectionPromise(t) ? 'staked' : 'handshake';
export const isTip = (t: DealTerm) =>
  t.kind === 'handshake' && (t.promise.type === 'crateHonest' || t.promise.type === 'crateHasContraband');
export const otherOf = (parties: readonly PlayerId[], id: PlayerId) => (parties[0] === id ? parties[1]! : parties[0]!);

/** One deal term as a plain sentence, written for the reader. */
export function describeTerm(w: Who, term: DealTerm, parties: readonly PlayerId[]): string {
  const from = term.from;
  const to = otherOf(parties, from);
  const sub = subject(w, from);
  switch (term.kind) {
    case 'coinsNow':
      return `${sub} ${verb(w, from, 'pay')} ${object(w, to)} ${coinsText(term.amount)} now.`;
    case 'coinsIf': {
      const happens = term.condition === 'inspected' ? 'is opened' : 'stays shut';
      const payer = from === w.you ? 'you' : w.name(from);
      return `If ${owner(w, term.crateOf)} crate ${happens}, ${payer} ${verb(w, from, 'pay')} ${object(w, to)} ${coinsText(term.amount)}.`;
    }
    case 'salesShare':
      return `${sub} ${verb(w, from, 'give')} ${object(w, to)} ${term.percent}% of ${from === w.you ? 'your' : 'their'} sales this round.`;
    case 'handshake': {
      const p = term.promise;
      if (p.type === 'freeText') return `${sub} ${verb(w, from, 'promise')}: “${p.text}”`;
      const crate = `${owner(w, p.crateOf, from)} crate`;
      if (p.type === 'willInspect') return `${sub} ${verb(w, from, 'promise')} to open ${crate}.`;
      if (p.type === 'wontInspect') return `${sub} ${verb(w, from, 'promise')} not to open ${crate}.`;
      return p.type === 'crateHonest'
        ? `${sub} ${verb(w, from, 'say')} ${crate} holds only what it declares.`
        : `${sub} ${verb(w, from, 'say')} ${crate} has contraband in it.`;
    }
  }
}

export interface OutcomeText { text: string; tone: 'good' | 'bad' | 'plain' }

export function describeOutcome(w: Who, term: DealTerm, outcome: TermOutcome | null): OutcomeText | null {
  if (!outcome) return null;
  const tip = isTip(term);
  switch (outcome.result) {
    case 'paid': return { text: `Paid ${outcome.amount}`, tone: 'plain' };
    case 'returned': return { text: `${coinsText(outcome.amount)} returned to ${object(w, term.from)}`, tone: 'plain' };
    case 'kept': return { text: tip ? 'True' : 'Kept', tone: 'good' };
    case 'broken': return { text: tip ? 'False' : 'Broken', tone: 'bad' };
    case 'unjudged': return { text: tip ? 'Not known yet' : 'Not judged yet', tone: 'plain' };
  }
}

export function describeStatus(w: Who, deal: Pick<DealView, 'status' | 'offeredBy' | 'parties'>): string {
  const other = otherOf(deal.parties, deal.offeredBy);
  switch (deal.status) {
    case 'open': return deal.offeredBy === w.you ? `Waiting for ${w.name(other)}` : 'Needs your answer';
    case 'accepted': return 'Agreed';
    case 'rejected': return `Rejected by ${object(w, other)}`;
    case 'withdrawn': return `Withdrawn by ${object(w, deal.offeredBy)}`;
    case 'lapsed': return `Fell through: ${object(w, deal.offeredBy)} could no longer keep it`;
    case 'expired': return 'Ran out of time';
    case 'unavailable': return 'No longer available';
  }
}

/** Coins `from` hands over now, and coins they lock until the round is settled. */
export function commitment(terms: readonly DealTerm[], from: PlayerId) {
  let now = 0, locked = 0, percent = 0;
  for (const t of terms) {
    if (t.from !== from) continue;
    if (t.kind === 'coinsNow') now += t.amount;
    if (t.kind === 'coinsIf') locked += t.amount;
    if (t.kind === 'salesShare') percent += t.percent;
  }
  return { now, locked, percent };
}

export function commitmentText(terms: readonly DealTerm[], you: PlayerId): string {
  const { now, locked, percent } = commitment(terms, you);
  const parts = [
    now > 0 && `pay ${coinsText(now)} now`,
    locked > 0 && `lock ${coinsText(locked)} until the round is settled`,
    percent > 0 && `give up ${percent}% of your sales`,
  ].filter((p): p is string => !!p);
  const cost = parts.length === 0 ? 'This costs you no coins.'
    : `You will ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}.`;
  const staked = terms.some((t) => t.from === you && isInspectionPromise(t));
  return staked ? `${cost} Break your word about a crate and you lose all your coins.` : cost;
}

/** Why you cannot send or accept these terms, or null if you can. */
export function termsProblem(
  terms: readonly DealTerm[],
  me: { you: PlayerId; coins: number; promisedPct: number },
): string | null {
  if (terms.length === 0) return 'Add at least one term.';
  for (const t of terms) {
    if ((t.kind === 'coinsNow' || t.kind === 'coinsIf') && !(t.amount >= 1)) return 'Enter how many coins.';
    if (t.kind === 'salesShare' && !(t.percent >= 1 && t.percent <= 100)) return 'Enter a share from 1 to 100%.';
    if (t.kind === 'handshake' && t.promise.type === 'freeText' && !t.promise.text.trim()) {
      return 'Write the promise, or remove it.';
    }
  }
  const { now, locked, percent } = commitment(terms, me.you);
  if (now + locked > me.coins) return `This needs ${coinsText(now + locked)} from you. You have ${me.coins}.`;
  if (percent + me.promisedPct > 100) return `You have already promised ${me.promisedPct}% of your sales.`;
  return null;
}
