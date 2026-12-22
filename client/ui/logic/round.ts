import { GOODS } from '@black-market/shared';
import type { Balance, Crate, DealView, GameView, Good, LegalGood, PlayerId } from '@black-market/shared';
import { inspectionPromises } from '@black-market/rules/dealing';
import { crateCost, fineFor, isContraband, isHonest, saleValue } from '@black-market/rules/economy';
import { otherOf } from './sentences.ts';

export const meIn = (view: GameView) => view.players.find((p) => p.id === view.you)!;
export const isOfficer = (view: GameView) => view.officerId === view.you;

/** Same rule as the engine: who the current phase is waiting for. */
export function waitingFor(view: GameView): PlayerId[] {
  const needed =
    view.phase === 'finished' ? []
    : view.phase === 'pack' ? view.players.filter((p) => p.id !== view.officerId)
    : view.phase === 'inspection' ? view.players.filter((p) => p.id === view.officerId)
    : view.players;
  return needed.filter((p) => !p.ready).map((p) => p.id);
}

export const crateKey = (round: number, crate: Crate) => `${round}:${crate.declared}:${crate.items.join()}`;

/** Names the full crate you could be marked ready with, or null while there is still something to do. */
export function fullCrateKey(view: GameView, crate: Crate, error: string | null): string | null {
  if (view.phase !== 'pack' || isOfficer(view) || meIn(view).ready || error) return null;
  if (crate.items.length < view.balance.crateSize) return null;
  return crateKey(view.round, crate);
}

/** One good's price in coins, e.g. 14.4 */
export const priceOf = (b: Balance, pct: Record<Good, number>, good: Good) =>
  Math.round(b.basePrice[good] * pct[good]) / 100;
export const priceText = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ''));

/** Prices before the most recent change, or null in the first round. */
export function previousPrices(view: GameView): Record<Good, number> | null {
  const changes = view.log.filter((e) => e.type === 'pricesChanged');
  if (changes.length === 0) return null;
  const before = changes.at(-2);
  if (before) return before.pricePct;
  const { legal, contraband } = view.balance.price.startPct;
  return Object.fromEntries(GOODS.map((g) => [g, isContraband(g) ? contraband : legal])) as Record<Good, number>;
}

export interface CrateSums {
  cost: number;
  revenue: number;
  /** Fine and what still sells, if the officer opens it. */
  fine: number;
  revenueIfOpened: number;
  payoutIfOpened: number;
  undeclared: Good[];
  honest: boolean;
}

export function crateSums(view: Pick<GameView, 'balance' | 'pricePct'>, items: Good[], declared: LegalGood): CrateSums {
  const { balance, pricePct } = view;
  const undeclared = items.filter((g) => g !== declared);
  const honest = isHonest({ items, declared });
  return {
    cost: crateCost(balance, items),
    revenue: saleValue(balance, pricePct, items),
    fine: fineFor(balance, undeclared),
    revenueIfOpened: saleValue(balance, pricePct, items.filter((g) => g === declared)),
    payoutIfOpened: honest ? items.length * balance.officer.honestPayoutPerItem : 0,
    undeclared,
    honest,
  };
}

/** What everyone at the table has seen of a merchant's past crates. */
export function publicRecord(view: GameView, id: PlayerId) {
  let honest = 0, caught = 0;
  for (const e of view.log) {
    if (e.type === 'crateOpened' && e.merchantId === id && e.round < view.round) e.honest ? honest++ : caught++;
  }
  return { honest, caught };
}

export function recordText({ honest, caught }: { honest: number; caught: number }): string {
  if (honest + caught === 0) return 'Never opened so far';
  return [caught > 0 && `Caught ${caught}x`, honest > 0 && `Honest ${honest}x`].filter(Boolean).join(', ');
}

/** Your accepted deals this round that mention a crate. */
export const dealsAbout = (view: GameView, crateOf: PlayerId): DealView[] =>
  view.deals.filter((d) => d.round === view.round && d.status === 'accepted' && d.terms.some((t) =>
    (t.kind === 'coinsIf' && t.crateOf === crateOf) ||
    (t.kind === 'salesShare' && t.from === crateOf) ||
    (t.kind === 'handshake' && 'crateOf' in t.promise && t.promise.crateOf === crateOf)));

/** Net conditional coins you gain if a crate is opened, and if it stays shut. */
export function dealStakes(view: GameView, crateOf: PlayerId) {
  let opened = 0, shut = 0;
  for (const d of view.deals) {
    if (d.round !== view.round || d.status !== 'accepted') continue;
    for (const t of d.terms) {
      if (t.kind !== 'coinsIf' || t.crateOf !== crateOf) continue;
      const amount = t.from === view.you ? -t.amount : t.amount;
      if (t.condition === 'inspected') opened += amount;
      else shut += amount;
    }
  }
  return { opened, shut };
}

/** What opening `selected`, or stopping now, would do to the officer's promises. Null if nothing is at risk. */
export function promiseWarning(view: GameView, selected: PlayerId | null, name: (id: PlayerId) => string): string | null {
  if (view.phase !== 'inspection' || !isOfficer(view)) return null;
  const { open, leave } = inspectionPromises(view);
  if (selected && leave.has(selected)) {
    return `You promised not to open ${name(selected)}'s crate. If you do, you lose all your coins.`;
  }
  const owed = view.players.filter((p) => open.has(p.id) && !p.crate?.opened && p.id !== selected).map((p) => `${name(p.id)}'s`);
  if (owed.length === 0) return null;
  return `You promised to open ${owed.join(' and ')} ${owed.length === 1 ? 'crate' : 'crates'}. If you don't, you lose all your coins.`;
}

/** The officer who broke their word this round, if one did. */
export const wordBroken = (view: GameView) =>
  view.log.flatMap((e) => (e.type === 'wordBroken' && e.round === view.round ? [e] : []))[0] ?? null;

export interface LedgerLine { label: string; amount: number }

/** Every coin that moved for you in a round. */
export function roundLedger(view: GameView, name: (id: PlayerId) => string): LedgerLine[] {
  const { you, round } = view;
  const lines: LedgerLine[] = [];
  const crate = meIn(view).crate;
  if (view.officerId === you) lines.push({ label: 'Officer wage', amount: view.balance.officer.wage });
  if (crate?.items) lines.push({ label: 'Bought goods', amount: -crateCost(view.balance, crate.items) });
  for (const e of view.log) {
    if (e.round !== round) continue;
    if (e.type === 'finePaid') {
      if (e.merchantId === you) lines.push({ label: 'Fine', amount: -e.paid });
      if (e.officerId === you) lines.push({ label: `Fine from ${name(e.merchantId)}`, amount: e.paid });
    }
    if (e.type === 'honestPayout') {
      if (e.merchantId === you) lines.push({ label: 'Paid for an honest crate', amount: e.paid });
      if (e.officerId === you) lines.push({ label: `Paid ${name(e.merchantId)} for an honest crate`, amount: -e.paid });
    }
    if (e.type === 'goodsSold' && e.merchantId === you) lines.push({ label: 'Sales', amount: e.revenue });
  }
  for (const d of view.deals) {
    if (d.round !== round || d.status !== 'accepted' || !d.parties.includes(you)) continue;
    let net = 0;
    d.terms.forEach((t, i) => {
      const o = d.outcomes[i];
      if (o?.result === 'paid') net += t.from === you ? -o.amount : o.amount;
    });
    if (net !== 0) lines.push({ label: `Deal with ${name(otherOf(d.parties, you))}`, amount: net });
  }
  const broken = wordBroken(view);
  if (broken?.playerId === you && broken.lost > 0) lines.push({ label: 'Broke your word: all coins to the port', amount: -broken.lost });
  return lines;
}

/** Written promises made to you that still need your verdict. */
export function promisesToJudge(view: GameView) {
  return view.deals.flatMap((deal) => deal.status !== 'accepted' || !deal.parties.includes(view.you) ? [] :
    deal.terms.flatMap((term, termIndex) =>
      term.kind === 'handshake' && term.promise.type === 'freeText' && term.from !== view.you &&
      deal.outcomes[termIndex]?.result === 'unjudged' ? [{ deal, term, termIndex }] : []));
}

/** Everyone may know that two players have a deal, though not what is in it. */
export const dealsMade = (view: GameView, name: (id: PlayerId) => string): string[] =>
  view.log.flatMap((e) => (e.type === 'dealMade' && e.round === view.round
    ? [`${name(e.players[0])} and ${name(e.players[1])} made a deal.`] : []));
