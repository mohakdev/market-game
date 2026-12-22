import type { GameView, PlayerId } from '@black-market/shared';
import { fineFor } from '@black-market/rules/economy';
import { coinsText } from './names.ts';
import { otherOf } from './sentences.ts';
import { buildTimeline } from './timeline.ts';

export interface Award { title: string; players: PlayerId[]; detail: string }

/** Leaders of a tally. Nothing is awarded for zero, or when more than two players tie. */
function top(tally: Map<PlayerId, number>): { players: PlayerId[]; best: number } | null {
  const best = Math.max(0, ...tally.values());
  const players = [...tally].filter(([, n]) => n === best).map(([id]) => id);
  return best > 0 && players.length <= 2 ? { players, best } : null;
}

export function computeAwards(view: GameView): Award[] {
  const tally = () => new Map<PlayerId, number>();
  const add = (m: Map<PlayerId, number>, id: PlayerId, n: number) => m.set(id, (m.get(id) ?? 0) + n);
  const smuggled = tally(), fined = tally(), broken = tally(), honest = tally(), seized = tally();
  let bribe: { from: PlayerId; to: PlayerId; amount: number } | null = null;

  for (const { officerId, entries } of buildTimeline(view)) {
    for (const e of entries) {
      if (e.kind === 'crate') {
        if (!e.lie) add(honest, e.merchantId, 1);
        else if (!e.opened) add(smuggled, e.merchantId, e.items.filter((g) => g !== e.declared).length);
        add(fined, e.merchantId, e.fine);
        add(seized, officerId, e.seized.length);
      } else {
        if (e.bribe > (bribe?.amount ?? 0)) bribe = { from: otherOf(e.deal.parties, officerId), to: officerId, amount: e.bribe };
        e.deal.terms.forEach((t, i) => { if (e.deal.outcomes[i]?.result === 'broken') add(broken, t.from, 1); });
      }
    }
  }

  const awards: Award[] = [];
  const give = (title: string, m: Map<PlayerId, number>, detail: (n: number) => string) => {
    const t = top(m);
    if (t) awards.push({ title, players: t.players, detail: detail(t.best) });
  };
  if (bribe) {
    const to = bribe.to === view.you ? 'you' : view.players.find((p) => p.id === bribe.to)!.name;
    awards.push({ title: 'Biggest bribe', players: [bribe.from], detail: `${coinsText(bribe.amount)} to ${to}` });
  }
  give('Best liar', smuggled, (n) => `${n} undeclared ${n === 1 ? 'good' : 'goods'} past the gate`);
  give('Word is worth nothing', broken, (n) => `${n} broken ${n === 1 ? 'promise' : 'promises'} or false ${n === 1 ? 'tip' : 'tips'}`);
  give('Sharpest eye', seized, (n) => `${n} ${n === 1 ? 'good' : 'goods'} seized`);
  give('Customs’ favourite customer', fined, (n) => `${coinsText(n)} in fines`);
  give('Cleanest hands', honest, (n) => `${n} honest ${n === 1 ? 'crate' : 'crates'}`);
  return awards;
}

/** Highest possible fine for a crate of this size, for the officer's planning. */
export const worstFine = (view: GameView, count: number) => fineFor(view.balance, Array(count).fill('relics'));
