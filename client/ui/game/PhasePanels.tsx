import type { Balance, PlayerId } from '@black-market/shared';
import { useGame, useUi } from '../context.ts';
import { useWide } from '../hooks.ts';
import { JudgePromises } from '../deals/Judge.tsx';
import { GOOD_NAMES, coinsText, goodsText, itemsText } from '../logic/names.ts';
import {
  crateSums, dealStakes, dealsAbout, isOfficer, meIn, publicRecord, recordText, roundLedger, wordBroken,
} from '../logic/round.ts';
import { describeTerm, kindOf, isTip } from '../logic/sentences.ts';
import { Icon } from '../parts/icons.tsx';
import { GoodsRow, PlayerTag, PrivateSheet, PublicSheet, Stamp } from '../parts/parts.tsx';
import { Prices } from './Prices.tsx';

export function MarketPanel() {
  const { view, who } = useGame();
  const wide = useWide();
  const { officer, crateSize } = view.balance;
  return (
    <>
      <PublicSheet className="role">
        {isOfficer(view) ? <>
          <h2>You are the customs officer</h2>
          <p>You earned {officer.wage} coins in wages. This round you choose which crates to open, and everyone will want to talk to you first.</p>
        </> : <>
          <h2>{who.name(view.officerId)} is the customs officer</h2>
          <p>You are a merchant. Next you will secretly pack a crate of up to {crateSize} goods. Pick what sells well and decide how much of the truth to declare.</p>
        </>}
      </PublicSheet>
      {!wide && <Prices />}
    </>
  );
}

/** Phone only: who sent what, one tap from a deal. On a laptop the player list shows this. */
export function DealsOverview({ incoming, onDeals, onDeal }: { incoming: number; onDeals: () => void; onDeal: (id: PlayerId) => void }) {
  const { view } = useGame();
  return (
    <>
      {incoming > 0 && <button className="main offer-alert" onClick={onDeals}>{incoming === 1 ? 'Answer 1 offer' : `Answer ${incoming} offers`}</button>}
      <PublicSheet>
        <h2>Crates on the dock</h2>
        <ul className="records">
          {view.players.filter((p) => p.id !== view.you).map((p) => (
            <li key={p.id}><PlayerTag id={p.id} />
              <span>{p.id === view.officerId ? 'Customs officer' : p.crate ? `Declares ${p.crate.count} ${GOOD_NAMES[p.crate.declared]}` : 'Sent nothing'}</span>
              <button onClick={() => onDeal(p.id)} aria-label={`Make a deal with ${p.name}`}>Deal</button>
            </li>
          ))}
        </ul>
      </PublicSheet>
    </>
  );
}

function finePerItem(b: Balance): string {
  const fines = Object.values(b.basePrice).map((p) => (p * b.officer.finePct) / 100);
  return `${Math.min(...fines)} to ${Math.max(...fines)}`;
}

function YourCrate() {
  const { view } = useGame();
  const crate = meIn(view).crate;
  if (!crate?.items) return null;
  const s = crateSums(view, crate.items, crate.declared);
  const stakes = dealStakes(view, view.you);
  const deals = (n: number) => (n === 0 ? '' : n > 0 ? `, and deals pay you ${n}` : `, and deals cost you ${-n}`);
  return (
    <PrivateSheet who="Only you see what is inside" className="your-crate">
      <h2>Your crate, declared as {GOOD_NAMES[crate.declared]}</h2>
      <GoodsRow items={crate.items} declared={crate.declared} />
      {!crate.opened && <dl className="stakes">
        <dt>If it stays shut</dt><dd>Sells for {s.revenue}{deals(stakes.shut)}.</dd>
        <dt>If it is opened</dt><dd>{s.honest
          ? `The officer pays you up to ${s.payoutIfOpened}, and it still sells for ${s.revenue}${deals(stakes.opened)}.`
          : `You lose ${itemsText(s.undeclared.length)} and pay a fine of up to ${s.fine}. The rest sells for ${s.revenueIfOpened}${deals(stakes.opened)}.`}</dd>
      </dl>}
    </PrivateSheet>
  );
}

export function InspectionPanel({ selected, select }: { selected: PlayerId | null; select: (id: PlayerId) => void }) {
  const { view, who, isRevealed } = useGame();
  const officer = isOfficer(view);
  // Whatever was opened last is what everyone wants to see.
  const order = view.log.flatMap((e) => (e.type === 'crateOpened' && e.round === view.round ? [e.merchantId] : []));
  const crates = view.players.filter((p) => p.crate)
    .sort((a, b) => (officer ? 0 : order.indexOf(b.id) - order.indexOf(a.id)));
  const opened = crates.filter((p) => p.crate!.opened).length;
  const left = view.inspectionsAllowed - opened;
  return (
    <>
      {!officer && opened === 0 && <YourCrate />}
      <PublicSheet className="inspection">
        <h2>{officer
          ? left > 0 ? `Choose a crate. ${left} ${left === 1 ? 'inspection' : 'inspections'} left.` : crates.length ? 'No inspections left' : 'Nobody sent a crate'
          : left === 0 ? `${who.name(view.officerId)} has no inspections left`
          : `${who.name(view.officerId)} can open ${left === view.inspectionsAllowed ? '' : 'another '}${left} of ${crates.length} crates`}</h2>
        {officer && left > 0 && crates.length > 0 && <p className="small">Honest crate: you pay {view.balance.officer.honestPayoutPerItem} coins per item. Hidden goods: you earn {finePerItem(view.balance)} each.</p>}
        <ul className="crate-list">
          {crates.map((p) => {
            const crate = p.crate!;
            const revealed = isRevealed(p.id);
            const canOpen = officer && !crate.opened && left > 0;
            const facts = <>
              <PlayerTag id={p.id} />
              <span className="crate-claim">Declares {crate.count} {GOOD_NAMES[crate.declared]}</span>
              {!crate.opened && <span className="crate-record">{recordText(publicRecord(view, p.id))}</span>}
            </>;
            return (
              <li key={p.id} className={`${selected === p.id ? 'selected' : ''} ${crate.opened ? 'opened' : ''}`}>
                {canOpen
                  ? <label className="crate-row"><input type="radio" name="crate" checked={selected === p.id} onChange={() => select(p.id)} />{facts}</label>
                  : <div className="crate-row">{facts}</div>}
                {crate.opened && (revealed && crate.items
                  ? <div className="crate-found"><GoodsRow items={crate.items} declared={crate.declared} /><Stamp land honest={crate.items.every((g) => g === crate.declared)} /></div>
                  : <p className="opening" role="status">Opening the crate</p>)}
                {officer && !crate.opened && <CrateDeals id={p.id} />}
              </li>
            );
          })}
        </ul>
      </PublicSheet>
      {!officer && opened > 0 && <YourCrate />}
    </>
  );
}

/** The officer's own agreements about one crate, so a promise is not forgotten under time pressure. */
function CrateDeals({ id }: { id: PlayerId }) {
  const { view, who } = useGame();
  const deals = dealsAbout(view, id);
  if (deals.length === 0) return null;
  const { opened, shut } = dealStakes(view, id);
  const pays = (n: number) => (n === 0 ? 'your deals pay nothing' : n > 0 ? `you get ${coinsText(n)}` : `you pay ${coinsText(-n)}`);
  return (
    <div className="crate-deals">
      <p className="sheet-who"><Icon name="eye" size={16} />Your deals about this crate</p>
      <ul>
        {deals.flatMap((d) => d.terms.filter((t) =>
          (t.kind === 'coinsIf' && t.crateOf === id) || (t.kind === 'salesShare' && t.from === id) ||
          (t.kind === 'handshake' && 'crateOf' in t.promise && t.promise.crateOf === id))
          .map((t, i) => <li key={d.id + i}><Icon name={kindOf(t) === 'enforced' ? 'seal' : 'hand'} size={16} /><span>{describeTerm(who, t, d.parties)}{kindOf(t) !== 'enforced' && (isTip(t) ? ' (may be false)' : ' Break this and you lose all your coins.')}</span></li>))}
      </ul>
      {(opened !== 0 || shut !== 0) && <p><b>Leave it shut: {pays(shut)}. Open it: {pays(opened)}.</b></p>}
    </div>
  );
}

export function RevealPanel() {
  const { view, who } = useGame();
  const { state } = useUi();
  const wide = useWide();
  const mine = meIn(view).crate;
  const lines = roundLedger(view, who.name);
  const total = lines.reduce((sum, l) => sum + l.amount, 0);
  const inspected = view.players.filter((p) => p.crate?.opened);
  const shut = view.players.filter((p) => p.crate && !p.crate.opened);
  const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
  const broken = wordBroken(view);
  const seized = mine?.items?.filter((g) => g !== mine.declared) ?? [];
  const headline =
    isOfficer(view) ? `You opened ${inspected.length} of ${inspected.length + shut.length} crates`
    : !mine ? 'You sent nothing this round'
    : !mine.opened ? 'Your crate got through unopened'
    : seized.length === 0 ? 'Your crate was opened, and it was honest'
    : `Caught. You lost ${goodsText(seized)}`;
  return (
    <>
      <PrivateSheet who="Only you see your accounts" className="result">
        <h2>{headline}</h2>
        <table className="ledger">
          <tbody>
            {lines.map((l, i) => <tr key={i}><th scope="row">{l.label}</th><td>{signed(l.amount)}</td></tr>)}
          </tbody>
          <tfoot><tr><th scope="row">This round</th><td>{signed(total)}</td></tr></tfoot>
        </table>
      </PrivateSheet>
      {state.you && <JudgePromises view={view} who={who} />}
      <PublicSheet>
        <h2>At the gate</h2>
        {broken && <p className="word-broken"><Icon name="hand" size={18} /><b>{broken.playerId === view.you ? 'You' : who.name(broken.playerId)} broke a promise about opening a crate{broken.lost > 0 ? ` and lost all ${coinsText(broken.lost)} to the port.` : ', but had no coins left to lose.'}</b></p>}
        <ul className="crate-list">
          {inspected.map((p) => (
            <li key={p.id} className="opened">
              <div className="crate-row"><PlayerTag id={p.id} /><span className="crate-claim">Declared {p.crate!.count} {GOOD_NAMES[p.crate!.declared]}</span></div>
              <div className="crate-found"><GoodsRow items={p.crate!.items ?? []} declared={p.crate!.declared} /><Stamp honest={(p.crate!.items ?? []).every((g) => g === p.crate!.declared)} /></div>
            </li>
          ))}
        </ul>
        {shut.length > 0 && <p>{shut.map((p) => (p.id === view.you ? 'Your crate' : p.name)).join(', ')}: not opened. What was inside stays secret until the end.</p>}
        {inspected.length + shut.length === 0 && <p>No crates came through this round.</p>}
      </PublicSheet>
      {!wide && <Prices />}
    </>
  );
}
