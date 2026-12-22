import { GOODS, LEGAL_GOODS } from '@black-market/shared';
import { useGame } from '../context.ts';
import { GOOD_NAMES, coinsText, goodsText } from '../logic/names.ts';
import { crateSums, isOfficer, priceOf, priceText, publicRecord, recordText } from '../logic/round.ts';
import { GoodIcon } from '../parts/icons.tsx';
import { PlayerTag, PrivateSheet, PublicSheet } from '../parts/parts.tsx';
import type { Pack } from './usePack.ts';

export function PackPanel({ pack }: { pack: Pack }) {
  const { view } = useGame();
  return isOfficer(view) ? <OfficerDesk /> : <Packing pack={pack} />;
}

function Packing({ pack }: { pack: Pack }) {
  const { view } = useGame();
  const { crate } = pack;
  const { items, declared } = crate;
  const size = view.balance.crateSize;
  const full = items.length >= size;
  const sums = crateSums(view, items, declared);
  return (
    <PrivateSheet className="packing" who="Only you see what is inside">
      <div className="shelf" role="group" aria-label="Add goods">
        {GOODS.map((g) => {
          const poor = !pack.canAfford(g);
          return (
            <button key={g} disabled={full || poor} onClick={() => pack.add(g)}
              aria-label={`Add ${GOOD_NAMES[g]}. Costs ${priceText((view.balance.basePrice[g] * view.balance.buyCostPct) / 100)}, sells for ${priceText(priceOf(view.balance, view.pricePct, g))}.`}>
              <GoodIcon good={g} size={28} />
              <b>{GOOD_NAMES[g]}</b>
              <span>Buy {priceText((view.balance.basePrice[g] * view.balance.buyCostPct) / 100)}</span>
              <span>{pack.soldOut.has(g) ? 'Sold out' : poor && !full ? 'Too costly' : `Sell ${Math.round(priceOf(view.balance, view.pricePct, g) * 10) / 10}`}</span>
            </button>
          );
        })}
      </div>
      <ul className="slots" aria-label={`Your crate, ${items.length} of ${size}`}>
        {Array.from({ length: size }, (_, i) => {
          const g = items[i];
          return (
            <li key={i}>{g
              ? <button className={g !== declared ? 'undeclared' : ''} onClick={() => pack.removeAt(i)} aria-label={`Remove ${GOOD_NAMES[g]}${g !== declared ? ', not declared' : ''}`}><GoodIcon good={g} size={30} /></button>
              : <span className="slot-empty" />}</li>
          );
        })}
      </ul>
      <fieldset className="declare">
        <legend>Declare</legend>
        {LEGAL_GOODS.map((g) => (
          <label key={g} className={g === declared ? 'on' : ''}>
            <input type="radio" name="declared" checked={g === declared} onChange={() => pack.declare(g)} />{GOOD_NAMES[g]}
          </label>
        ))}
      </fieldset>
      {pack.error
        ? <p className="form-problem" role="alert">{pack.error} Check your crate before you finish.</p>
        : <p className={`crate-truth ${sums.honest ? '' : 'lying'}`} role="status">
            {items.length === 0 ? 'Tap goods to pack them. Tap a slot to remove.'
              : sums.honest ? 'Honest crate. Everything matches what you declare.'
              : `This crate lies. Not declared: ${goodsText(sums.undeclared)}.`}
          </p>}
      <dl className="sums">
        <div><dt>Cost</dt><dd>{sums.cost}</dd></div>
        <div><dt>Sells for</dt><dd>{sums.revenue}</dd></div>
        <div><dt>If opened</dt><dd>{items.length === 0 ? 0 : sums.honest ? `+${sums.payoutIfOpened} from officer` : `Fine ${sums.fine}`}</dd></div>
      </dl>
    </PrivateSheet>
  );
}

function OfficerDesk() {
  const { view } = useGame();
  const { balance } = view;
  const merchants = view.players.filter((p) => p.id !== view.officerId);
  return (
    <PublicSheet className="desk">
      <h2>You are customs. They are packing.</h2>
      <p>Soon you can open up to half the crates, rounded up. If all {merchants.length} merchants send one, that is {Math.ceil(merchants.length * balance.officer.inspectShare)}.</p>
      <h3>What each hidden item is worth to you</h3>
      <ul className="fine-list">
        {GOODS.map((g) => <li key={g}><GoodIcon good={g} /><span>{GOOD_NAMES[g]}</span><b>{priceText((balance.basePrice[g] * balance.officer.finePct) / 100)}</b></li>)}
      </ul>
      <p>Open an honest crate and you pay {balance.officer.honestPayoutPerItem} coins per item, up to {coinsText(balance.officer.honestPayoutPerItem * balance.crateSize)}.</p>
      <h3>What you have seen of them</h3>
      <ul className="records">
        {merchants.map((p) => <li key={p.id}><PlayerTag id={p.id} /><span>{recordText(publicRecord(view, p.id))}</span></li>)}
      </ul>
    </PublicSheet>
  );
}
