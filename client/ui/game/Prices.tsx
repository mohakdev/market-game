import { GOODS } from '@black-market/shared';
import type { ContrabandGood, Good } from '@black-market/shared';
import { isContraband } from '@black-market/rules/economy';
import { useGame } from '../context.ts';
import { GOOD_NAMES } from '../logic/names.ts';
import { previousPrices, priceOf, priceText } from '../logic/round.ts';
import { GoodIcon } from '../parts/icons.tsx';
import { PublicSheet } from '../parts/parts.tsx';

export function Change({ good }: { good: Good }) {
  const { view } = useGame();
  const before = previousPrices(view);
  const diff = before ? view.pricePct[good] - before[good] : 0;
  if (diff === 0) return <span className="change">{before ? 'No change' : 'Opening'}</span>;
  return <span className={`change ${diff > 0 ? 'up' : 'down'}`}><span aria-hidden="true">{diff > 0 ? '▲' : '▼'}</span> <span className="change-word">{diff > 0 ? 'Up' : 'Down'} </span>{Math.abs(diff)}%</span>;
}

export function Prices() {
  const { view } = useGame();
  const { balance, pricePct, stockStart } = view;
  return (
    <PublicSheet className="prices">
      <table>
        <caption>{view.phase === 'reveal' ? 'New prices' : 'Prices this round'}</caption>
        <thead><tr><th scope="col">Good</th><th scope="col">Buy</th><th scope="col">Sell</th><th scope="col">Change</th></tr></thead>
        <tbody>
          {GOODS.map((g) => (
            <tr key={g}>
              <th scope="row"><GoodIcon good={g} /><span>{GOOD_NAMES[g]}<small>{isContraband(g) ? `Contraband, ${stockStart[g as ContrabandGood]} in port` : 'Legal'}</small></span></th>
              <td>{priceText((balance.basePrice[g] * balance.buyCostPct) / 100)}</td>
              <td><b>{priceText(priceOf(balance, pricePct, g))}</b><small>{pricePct[g]}% of base</small></td>
              <td><Change good={g} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small">Buying costs never change. Goods sell for less after people sell them, and more after nobody does.</p>
    </PublicSheet>
  );
}
