import type { DealView, GameView, Good, LegalGood, PlayerId } from '@black-market/shared';

export interface CrateEntry {
  kind: 'crate';
  key: string;
  players: PlayerId[];
  lie: boolean;
  merchantId: PlayerId;
  items: Good[];
  declared: LegalGood;
  opened: boolean;
  revenue: number;
  fine: number;
  payout: number;
  seized: Good[];
}
export interface DealEntry {
  kind: 'deal';
  key: string;
  players: PlayerId[];
  lie: boolean;
  deal: DealView;
  /** Coins a merchant actually paid the officer through this deal. */
  bribe: number;
}
export type TimelineEntry = CrateEntry | DealEntry;
export interface TimelineRound { round: number; officerId: PlayerId; idle: PlayerId[]; entries: TimelineEntry[] }

/** Coins that reached the officer from the other party. */
export function bribePaid(deal: DealView, officerId: PlayerId): number {
  if (deal.status !== 'accepted' || !deal.parties.includes(officerId)) return 0;
  return deal.terms.reduce((sum, t, i) => {
    const o = deal.outcomes[i];
    return sum + (t.from !== officerId && o?.result === 'paid' ? o.amount : 0);
  }, 0);
}

/** The whole truth, round by round. Expects a finished view. */
export function buildTimeline(view: GameView): TimelineRound[] {
  const rounds: TimelineRound[] = [];
  for (const start of view.log) {
    if (start.type !== 'roundStarted') continue;
    const { round, officerId } = start;
    const log = view.log.filter((e) => e.round === round);
    const crates: CrateEntry[] = [];
    for (const e of log) {
      if (e.type !== 'crateTruth') continue;
      const entry: CrateEntry = {
        kind: 'crate', key: `c${round}-${e.merchantId}`, players: [e.merchantId], lie: !e.honest,
        merchantId: e.merchantId, items: e.items, declared: e.declared, opened: e.opened,
        revenue: 0, fine: 0, payout: 0, seized: [],
      };
      for (const x of log) {
        if (x.type === 'goodsSold' && x.merchantId === e.merchantId) entry.revenue = x.revenue;
        if (x.type === 'finePaid' && x.merchantId === e.merchantId) { entry.fine = x.paid; entry.seized = x.seized; }
        if (x.type === 'honestPayout' && x.merchantId === e.merchantId) entry.payout = x.paid;
      }
      crates.push(entry);
    }
    const deals = view.deals.filter((d) => d.round === round).map((deal): DealEntry => ({
      kind: 'deal', key: deal.id + round, players: [...deal.parties],
      lie: deal.outcomes.some((o) => o?.result === 'broken'),
      deal, bribe: bribePaid(deal, officerId),
    }));
    const packed = new Set(crates.map((c) => c.merchantId));
    rounds.push({
      round, officerId, entries: [...deals, ...crates],
      idle: view.players.map((p) => p.id).filter((id) => id !== officerId && !packed.has(id)),
    });
  }
  return rounds;
}

export type TimelineFilter = 'all' | 'lies' | 'deals';

export const matches = (e: TimelineEntry, filter: TimelineFilter, player: PlayerId | null) =>
  (filter === 'all' || (filter === 'lies' ? e.lie : e.kind === 'deal')) &&
  (player === null || e.players.includes(player));
