import { useEffect, useState } from 'react';
import { GOODS, LEGAL_GOODS } from '@black-market/shared';
import type { Crate, GameView, Good, LegalGood } from '@black-market/shared';
import { crateCost, saleValue } from '@black-market/rules/economy';
import { useUi } from '../context.ts';
import { useLatest } from '../hooks.ts';
import { PackSync } from '../logic/packSync.ts';
import { meIn } from '../logic/round.ts';

export function usePack(view: GameView) {
  const { client } = useUi();
  const latest = useLatest(client);
  const [, redraw] = useState(0);
  const [sync] = useState(() => new PackSync(
    (crate) => latest.current.act({ type: 'packCrate', ...crate }),
    () => redraw((n) => n + 1),
  ));
  const me = meIn(view);
  const server: Crate | null = me.crate?.items ? { items: me.crate.items, declared: me.crate.declared } : null;
  // Until you choose, the declaration follows what you pack, so nobody lies by accident.
  const [chosen, setChosen] = useState<LegalGood | null>(null);
  const best = (['tea', 'cloth', 'spice'] as const).toSorted((a, b) => margin(view, b) - margin(view, a))[0]!;
  const honestGuess = (items: readonly Good[]): LegalGood => {
    const amount = (g: LegalGood) => items.filter((i) => i === g).length;
    const most = LEGAL_GOODS.toSorted((a, b) => amount(b) - amount(a))[0]!;
    return amount(most) > 0 ? most : best;
  };

  useEffect(() => { sync.confirm(server); }, [sync, view]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { sync.reset(); setChosen(null); }, [sync, view.round, view.phase]);

  const crate: Crate = sync.draft ?? server ?? { items: [], declared: chosen ?? best };
  // After a refresh, a declaration that differs from the guess must have been deliberate.
  const deliberate = chosen ?? (crate.items.length > 0 && crate.declared !== honestGuess(crate.items) ? crate.declared : null);
  const serverCost = server ? crateCost(view.balance, server.items) : 0;
  const coins = (me.coins ?? 0) + serverCost - crateCost(view.balance, crate.items);
  const pack = (items: Good[]) => sync.edit({ items, declared: deliberate ?? honestGuess(items) });

  return {
    crate, coins, error: sync.error, soldOut: sync.soldOut,
    canAfford: (g: Good) => crateCost(view.balance, [...crate.items, g]) - crateCost(view.balance, crate.items) <= coins,
    add: (g: Good) => pack([...crate.items, g].sort((a, b) => GOODS.indexOf(a) - GOODS.indexOf(b))),
    removeAt: (i: number) => pack(crate.items.filter((_, j) => j !== i)),
    declare: (g: LegalGood) => { setChosen(g); sync.edit({ ...crate, declared: g }); },
    idle: () => sync.idle(),
  };
}
export type Pack = ReturnType<typeof usePack>;

const margin = (view: GameView, g: LegalGood) =>
  saleValue(view.balance, view.pricePct, Array(5).fill(g)) - crateCost(view.balance, Array(5).fill(g));
