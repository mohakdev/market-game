import { LEGAL_GOODS } from '@black-market/shared';
import type { DealTerm, DealView, GameAction, GameView, Good, LegalGood, PlayerId } from '@black-market/shared';
import { inspectionPromises } from './dealing.ts';
import { crateCost, isHonest, saleValue } from './economy.ts';
import type { Rng } from './rng.ts';

/**
 * Bots see only a GameView, exactly like a person, so they cannot cheat.
 * They negotiate through structured deals and never chat.
 */
export type MerchantStyle = 'honest' | 'mixed' | 'smuggler';
export type OfficerStyle = 'lax' | 'selective' | 'heavy';

export interface BotStyle {
  merchant: MerchantStyle;
  officer: OfficerStyle;
  /** Whether this bot offers bribes when it has something to hide. */
  bribes: boolean;
}

export const MERCHANT_STYLES: MerchantStyle[] = ['honest', 'mixed', 'smuggler'];
export const OFFICER_STYLES: OfficerStyle[] = ['lax', 'selective', 'heavy'];

/** Below this, an officer gains more by opening the crate. */
const SMALLEST_USEFUL_BRIBE = 15;

const pick = <T>(items: readonly T[], rng: Rng): T => items[Math.floor(rng() * items.length)]!;

/** An all-round opponent for real games. */
export const casualBot = (rng: Rng): BotStyle => ({
  merchant: pick(MERCHANT_STYLES, rng),
  officer: pick(['selective', 'selective', 'heavy', 'lax'] as const, rng),
  bribes: true,
});

const me = (view: GameView) => view.players.find((p) => p.id === view.you)!;
const isOfficer = (view: GameView) => view.officerId === view.you;

// ---------------------------------------------------------------- packing

type Pack = Extract<GameAction, { type: 'packCrate' }>;

function bestLegal(view: GameView): LegalGood {
  const margin = (g: LegalGood) =>
    saleValue(view.balance, view.pricePct, Array(view.balance.crateSize).fill(g)) -
    crateCost(view.balance, Array(view.balance.crateSize).fill(g));
  return [...LEGAL_GOODS].sort((a, b) => margin(b) - margin(a))[0]!;
}

/**
 * Crates this bot would like, best first. Contraband may be sold out, so the caller tries
 * each until one is accepted.
 */
export function packOptions(view: GameView, style: BotStyle, rng: Rng): Pack[] {
  const { balance, pricePct } = view;
  const legal = bestLegal(view);
  // Honest-looking declarations vary a little so they carry less information.
  const cover = rng() < 0.8 ? legal : pick(LEGAL_GOODS, rng);
  const coins = me(view).coins;
  const most =
    style.merchant === 'honest' ? 0
    : style.merchant === 'mixed' ? 1 + Math.floor(rng() * 3)
    : balance.crateSize;

  const options: { action: Pack; contraband: number; profit: number }[] = [];
  for (let relics = 0; relics <= most; relics++) {
    for (let gems = 0; relics + gems <= most; gems++) {
      const contraband = relics + gems;
      const declared = contraband > 0 ? cover : legal;
      const items: Good[] = [...Array(relics).fill('relics'), ...Array(gems).fill('gems')];
      while (items.length < balance.crateSize && crateCost(balance, [...items, declared]) <= coins) items.push(declared);
      if (items.length === 0 || crateCost(balance, items) > coins) continue;
      options.push({
        action: { type: 'packCrate', items, declared },
        contraband,
        profit: saleValue(balance, pricePct, items) - crateCost(balance, items),
      });
    }
  }
  return options.sort((a, b) => b.contraband - a.contraband || b.profit - a.profit).map((o) => o.action);
}

// ---------------------------------------------------------------- deals

/** How much more this crate earns than an honest one, if nobody opens it. */
function smugglingUpside(view: GameView): number {
  const crate = me(view).crate;
  if (!crate?.items) return 0;
  const full = { items: crate.items, declared: crate.declared };
  if (isHonest(full)) return 0;
  const profit = (items: Good[]) =>
    saleValue(view.balance, view.pricePct, items) - crateCost(view.balance, items);
  return Math.max(0, profit(crate.items) - profit(Array(crate.items.length).fill(bestLegal(view))));
}

/** An opening bribe, or null if there is nothing to hide or nothing to offer. */
export function bribeOffer(view: GameView, style: BotStyle, rng: Rng): GameAction | null {
  if (isOfficer(view) || !style.bribes) return null;
  const upside = smugglingUpside(view);
  if (upside === 0) return null;
  const wanted = Math.max(1, Math.round(upside * (0.35 + rng() * 0.35)));
  // A token bribe only advertises guilt, so a small-time smuggler keeps quiet and hopes.
  if (wanted < SMALLEST_USEFUL_BRIBE) return null;
  const coins = Math.min(wanted, me(view).coins);
  const terms: DealTerm[] = [];
  if (coins > 0) {
    terms.push({ kind: 'coinsIf', from: view.you, amount: coins, crateOf: view.you, condition: 'notInspected' });
  }
  if (coins < wanted) {
    const sales = saleValue(view.balance, view.pricePct, me(view).crate!.items!);
    const percent = Math.min(50, Math.ceil(((wanted - coins) / sales) * 100));
    terms.push({ kind: 'salesShare', from: view.you, percent });
  }
  terms.push({ kind: 'handshake', from: view.officerId, promise: { type: 'wontInspect', crateOf: view.you } });
  return { type: 'offerDeal', to: view.officerId, terms };
}

/** Rough worth to this bot of accepting an offer, in coins. Handshakes count for nothing, except the officer's own promises. */
export function dealWorth(view: GameView, deal: Pick<DealView, 'terms'>): number {
  const allowed = view.inspectionsAllowed;
  const crates = view.players.filter((p) => p.crate).length || 1;
  return deal.terms.reduce((sum, term) => {
    let value = 0;
    if (term.kind === 'coinsNow') value = term.amount;
    if (term.kind === 'coinsIf') {
      // An officer decides who gets opened, so only the outcome they would choose can cost them.
      const opened = allowed / crates;
      const likely = term.condition === 'inspected' ? opened : 1 - opened;
      // The same goes for an officer who offers a bet on their own decision: they will never lose it.
      const payerDecides = term.from === view.officerId && !isOfficer(view);
      value = payerDecides ? 0 : term.amount * (isOfficer(view) && term.from !== view.you ? 1 : likely);
    }
    if (term.kind === 'salesShare') {
      const seller = view.players.find((p) => p.id === term.from)!;
      const count = seller.crate?.count ?? 0;
      // Its own sales are priced as if the crate were rich, whatever is inside. Haggling must not reveal it.
      const items = Array(count).fill(term.from === view.you ? 'gems' : seller.crate?.declared);
      value = (saleValue(view.balance, view.pricePct, items) * term.percent) / 100;
    }
    if (term.kind === 'handshake' && isOfficer(view) && 'crateOf' in term.promise) {
      // It will keep its word, so its word has a price: about what opening a shady crate, or an honest one, is worth.
      const { type, crateOf } = term.promise;
      const count = view.players.find((p) => p.id === crateOf)?.crate?.count ?? 0;
      if (type === 'wontInspect') value = ((SMALLEST_USEFUL_BRIBE - 1) * count) / view.balance.crateSize;
      if (type === 'willInspect') value = count * view.balance.officer.honestPayoutPerItem;
    }
    return sum + (term.from === view.you ? -value : value);
  }, 0);
}

/** Answers for every offer waiting on this bot. */
export function answerOffers(view: GameView): GameAction[] {
  return view.deals
    .filter((d) => d.status === 'open' && d.offeredBy !== view.you)
    .map((d) => ({
      type: dealWorth(view, d) > 0 ? 'acceptDeal' : 'rejectDeal',
      dealId: d.id,
      version: d.version,
    }));
}

// ---------------------------------------------------------------- inspection

/** Net coins this officer's deals pay if a crate is opened, minus if it is left shut. */
function dealSwing(view: GameView, crateOf: PlayerId): number {
  let swing = 0;
  for (const deal of view.deals) {
    if (deal.round !== view.round || deal.status !== 'accepted') continue;
    for (const term of deal.terms) {
      if (term.kind === 'coinsIf' && term.crateOf === crateOf) {
        const sign = (term.from === view.you ? -1 : 1) * (term.condition === 'inspected' ? 1 : -1);
        swing += sign * term.amount;
      }
      if (term.kind === 'salesShare' && term.from === crateOf) {
        const crate = view.players.find((p) => p.id === crateOf)!.crate!;
        const estimate = view.balance.basePrice.gems * crate.count * 0.8;
        swing -= (estimate * term.percent) / 100;
      }
    }
  }
  return swing;
}

const offeredBribe = (view: GameView, merchant: PlayerId) =>
  view.deals.some((d) => d.round === view.round && d.parties[0] === merchant &&
    d.terms.some((t) => t.from === merchant && t.kind !== 'handshake'));

/** The next crate to open, or null to stop. Call again after each opening. */
export function chooseInspection(view: GameView, style: BotStyle, rng: Rng): PlayerId | null {
  if (!isOfficer(view)) return null;
  const opened = view.players.filter((p) => p.crate?.opened).length;
  if (opened >= view.inspectionsAllowed) return null;

  // Breaking a promise costs everything, so keep those first.
  const { open, leave } = inspectionPromises(view);
  const owed = view.players.find((p) => open.has(p.id) && p.crate && !p.crate.opened);
  if (owed) return owed.id;
  if (style.officer === 'lax') return null;

  const { balance } = view;
  const candidates = view.players
    .filter((p) => p.crate && !p.crate.opened && !leave.has(p.id))
    .map((p) => {
      const count = p.crate!.count;
      // Nobody bribes to protect an honest crate, so an offer is itself a clue.
      const suspicion = Math.min(0.95, (offeredBribe(view, p.id) ? 0.85 : 0.35) + (rng() - 0.5) * 0.3);
      const typicalFine = (balance.basePrice.gems * balance.officer.finePct * count * 0.7) / 100;
      const gain =
        suspicion * typicalFine - (1 - suspicion) * count * balance.officer.honestPayoutPerItem + dealSwing(view, p.id);
      return { id: p.id, gain };
    })
    .sort((a, b) => b.gain - a.gain);
  const best = candidates[0];
  if (!best) return null;
  return style.officer === 'heavy' || best.gain > 0 ? best.id : null;
}
