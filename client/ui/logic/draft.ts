import type { DealTerm, DealView, GameView, PlayerId } from '@black-market/shared';
import type { TermKind } from './sentences.ts';

/** An offer being written. Kept above the deals panel so changing tabs never loses it. */
export interface DealDraft {
  to: PlayerId;
  terms: DealTerm[];
  /** Set when this answers someone's offer. */
  counters: { dealId: string; version: number } | null;
}

export type TermChoice = 'coinsNow' | 'coinsIf' | 'salesShare' | 'inspectPromise' | 'tip' | 'freeText';

export const TERM_CHOICES: { choice: TermChoice; label: string; kind: TermKind }[] = [
  { choice: 'coinsNow', label: 'Coins now', kind: 'enforced' },
  { choice: 'coinsIf', label: 'Coins if a crate is opened or not', kind: 'enforced' },
  { choice: 'salesShare', label: 'Share of sales', kind: 'enforced' },
  { choice: 'inspectPromise', label: 'Promise to open or not', kind: 'staked' },
  { choice: 'tip', label: 'Tip about a crate', kind: 'handshake' },
  { choice: 'freeText', label: 'Written promise', kind: 'handshake' },
];

export const crateOwners = (view: GameView): PlayerId[] => view.players.filter((p) => p.crate).map((p) => p.id);
const has = (view: GameView, id: PlayerId) => crateOwners(view).includes(id);

/** Whether this kind of term makes sense between you and `to` right now. */
export function canAdd(view: GameView, to: PlayerId, choice: TermChoice): boolean {
  const pair = [view.you, to];
  if (choice === 'coinsIf' || choice === 'tip') return crateOwners(view).length > 0;
  if (choice === 'salesShare') return pair.some((id) => has(view, id));
  if (choice === 'inspectPromise') return pair.includes(view.officerId) && crateOwners(view).length > 0;
  return true;
}

export function newTerm(view: GameView, to: PlayerId, choice: TermChoice): DealTerm {
  const { you, officerId } = view;
  const pair = [you, to];
  const merchantOf = pair.find((id) => id !== officerId && has(view, id)) ?? crateOwners(view)[0] ?? you;
  switch (choice) {
    case 'coinsNow': return { kind: 'coinsNow', from: you, amount: 5 };
    case 'coinsIf': return { kind: 'coinsIf', from: you === officerId ? to : you, amount: 10, crateOf: merchantOf, condition: 'notInspected' };
    case 'salesShare': return { kind: 'salesShare', from: has(view, you) ? you : to, percent: 20 };
    case 'inspectPromise': return { kind: 'handshake', from: officerId, promise: { type: 'wontInspect', crateOf: merchantOf } };
    case 'tip': {
      const third = crateOwners(view).find((id) => !pair.includes(id)) ?? merchantOf;
      return { kind: 'handshake', from: you, promise: { type: 'crateHasContraband', crateOf: third } };
    }
    case 'freeText': return { kind: 'handshake', from: you, promise: { type: 'freeText', text: '' } };
  }
}

/** The usual bribe, ready to edit: coins if the crate stays shut, and the officer's word that it will. */
export function bribeStarter(view: GameView, to: PlayerId): DealTerm[] | null {
  const { you, officerId } = view;
  if (you !== officerId && to !== officerId) return null;
  const merchant = you === officerId ? to : you;
  if (!has(view, merchant)) return null;
  return [newTerm(view, to, 'coinsIf'), newTerm(view, to, 'inspectPromise')];
}

export const counterDraft = (deal: DealView, you: PlayerId): DealDraft => ({
  to: deal.parties[0] === you ? deal.parties[1] : deal.parties[0],
  terms: deal.terms,
  counters: { dealId: deal.id, version: deal.version },
});

/** A counter-offer whose original has gone or moved on can no longer be sent. */
export const isStale = (view: GameView, draft: DealDraft) =>
  draft.counters !== null &&
  !view.deals.some((d) => d.id === draft.counters!.dealId && d.version === draft.counters!.version && d.status === 'open');
