import { CONTRABAND_GOODS, GOODS } from '@black-market/shared';
import type { Balance, ContrabandGood, Crate, Good, GameState, PlayerId } from '@black-market/shared';

// Everything is totalled in hundredths of a coin and rounded down once, at the end.

const baseTotal = (b: Balance, items: readonly Good[]) =>
  items.reduce((sum, good) => sum + b.basePrice[good], 0);

export const crateCost = (b: Balance, items: readonly Good[]) =>
  Math.floor((baseTotal(b, items) * b.buyCostPct) / 100);

export const fineFor = (b: Balance, undeclared: readonly Good[]) =>
  Math.floor((baseTotal(b, undeclared) * b.officer.finePct) / 100);

export const saleValue = (b: Balance, pricePct: Record<Good, number>, items: readonly Good[]) =>
  Math.floor(items.reduce((sum, good) => sum + b.basePrice[good] * pricePct[good], 0) / 100);

export const undeclaredItems = (crate: Crate) => crate.items.filter((g) => g !== crate.declared);
export const declaredItems = (crate: Crate) => crate.items.filter((g) => g === crate.declared);
export const isHonest = (crate: Crate) => crate.items.every((g) => g === crate.declared);

export const isContraband = (good: Good): good is ContrabandGood =>
  (CONTRABAND_GOODS as readonly Good[]).includes(good);

export const countOf = (items: readonly Good[], good: Good) =>
  items.reduce((n, g) => n + (g === good ? 1 : 0), 0);

export function stockFor(b: Balance, merchants: number): Record<ContrabandGood, number> {
  return {
    gems: Math.ceil(b.contrabandPerMerchant.gems * merchants),
    relics: Math.ceil(b.contrabandPerMerchant.relics * merchants),
  };
}

export function nextPrices(
  b: Balance,
  pricePct: Record<Good, number>,
  sold: readonly Good[],
  merchants: number,
): Record<Good, number> {
  const next = { ...pricePct };
  for (const good of GOODS) {
    const units = countOf(sold, good);
    const drop = b.price.dropPerUnitPerMerchant[isContraband(good) ? 'contraband' : 'legal'];
    const change =
      units > 0
        ? -Math.max(1, Math.round((drop * units) / merchants))
        : b.price.riseIfUnsold;
    next[good] = Math.min(b.price.maxPct, Math.max(b.price.minPct, pricePct[good] + change));
  }
  return next;
}

export const inspectionsAllowed = (state: Pick<GameState, 'balance' | 'crates'>) =>
  Math.ceil(Object.keys(state.crates).length * state.balance.officer.inspectShare);

/** Splits what the payer can afford in proportion to what is owed. Never pays out more than `available`. */
export function splitPayment(
  available: number,
  owed: readonly { to: PlayerId; due: number }[],
): { to: PlayerId; due: number; paid: number }[] {
  const total = owed.reduce((sum, o) => sum + o.due, 0);
  if (total <= available) return owed.map((o) => ({ ...o, paid: o.due }));
  const shares = owed.map((o) => ({ ...o, paid: Math.floor((available * o.due) / total) }));
  let left = available - shares.reduce((sum, s) => sum + s.paid, 0);
  for (const s of shares) {
    if (left > 0 && s.paid < s.due) {
      s.paid++;
      left--;
    }
  }
  return shares;
}
