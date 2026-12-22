import type { DealView } from '@black-market/shared';
import { useGame, useUi } from '../context.ts';
import { counterDraft } from '../logic/draft.ts';
import type { DealDraft } from '../logic/draft.ts';
import { coinsText } from '../logic/names.ts';
import { dealsMade, meIn, promisesToJudge } from '../logic/round.ts';
import { commitmentText, describeStatus, otherOf, termsProblem } from '../logic/sentences.ts';
import { Mark } from '../parts/icons.tsx';
import { PlayerTag } from '../parts/parts.tsx';
import { Builder } from './Builder.tsx';
import { crateNote } from '../game/Players.tsx';
import { DealCard } from './DealCard.tsx';

export function DealsPanel({ draft, setDraft }: { draft: DealDraft | null; setDraft: (d: DealDraft | null) => void }) {
  const { view, who } = useGame();
  const { act } = useUi();
  const trading = view.phase === 'deals';
  const now = view.deals.filter((d) => d.round === view.round);
  const incoming = now.filter((d) => d.status === 'open' && d.offeredBy !== view.you && d.id !== draft?.counters?.dealId);
  const outgoing = now.filter((d) => d.status === 'open' && d.offeredBy === view.you);
  const agreed = now.filter((d) => d.status === 'accepted');
  const closed = now.filter((d) => d.status !== 'open' && d.status !== 'accepted').reverse();
  const earlier = view.deals.filter((d) => d.round < view.round && d.status === 'accepted').reverse();
  const made = dealsMade(view, who.name);
  const card = (d: DealView, extra?: React.ReactNode) => (
    <DealCard key={d.id + d.round} who={who} deal={d} title={<PlayerTag id={otherOf(d.parties, view.you)} />} status={describeStatus(who, d)}>{extra}</DealCard>
  );

  const offers = incoming.length > 0 && (<section aria-label="Offers to you">
        <h2>{incoming.length === 1 ? 'An offer for you' : `${incoming.length} offers for you`}</h2>
        {incoming.map((d) => {
          const problem = termsProblem(d.terms, { you: view.you, coins: meIn(view).coins ?? 0, promisedPct: view.salesPromisedPct });
          const ref = { dealId: d.id, version: d.version };
          return card(d, <>
            <p className={problem ? 'form-problem' : 'commitment'}>{problem ?? commitmentText(d.terms, view.you)}</p>
            <div className="deal-buttons">
              <button className="main" disabled={!!problem} onClick={() => void act({ type: 'acceptDeal', ...ref })}>Accept</button>
              <button className="quiet" onClick={() => setDraft(counterDraft(d, view.you))}>Counter</button>
              <button className="quiet" onClick={() => void act({ type: 'rejectDeal', ...ref })}>Reject</button>
            </div>
          </>);
        })}
      </section>);

  return (
    <div className="deals-panel">
      {!draft && offers}
      {draft && incoming.length > 0 && <p className="on-dark" role="status"><b>{incoming.length === 1 ? 'A new offer is waiting below.' : `${incoming.length} offers are waiting below.`}</b></p>}

      {trading && draft && <Builder key={draft.to + (draft.counters?.dealId ?? '')} draft={draft} setDraft={setDraft} />}
      {draft && offers}
      {trading && !draft && <section className="start-deal">
        <h2>Make a deal with</h2>
        <div className="deal-partners">
          {view.players.map((p, i) => p.id !== view.you && (
            <button key={p.id} onClick={() => setDraft({ to: p.id, terms: [], counters: null })}>
              <Mark index={i} size={26} /><span>{p.name}<small className={p.id === view.officerId ? 'is-officer' : ''}>{crateNote(view, p.id)}</small></span>
            </button>
          ))}
        </div>
      </section>}

      {outgoing.length > 0 && <section><h2>Your open offers</h2>
        {outgoing.map((d) => card(d, <div className="deal-buttons">
          <button className="quiet" onClick={() => void act({ type: 'rejectDeal', dealId: d.id, version: d.version })}>Withdraw offer</button>
        </div>))}
      </section>}
      {agreed.length > 0 && <section><h2>Agreed this round</h2>{agreed.map((d) => card(d))}
        {view.escrow > 0 && <p className="small on-dark">{coinsText(view.escrow)} of yours are locked until the round is settled.</p>}
      </section>}
      {trading && made.length > 0 && <section><h2>Around the table</h2>
        <ul className="on-dark">{made.map((text, i) => <li key={i}>{text}</li>)}</ul>
      </section>}
      {closed.length > 0 && <details><summary>Closed this round ({closed.length})</summary>{closed.map((d) => card(d))}</details>}
      {earlier.length > 0 && <details open={!trading && promisesToJudge(view).length > 0}><summary>Earlier rounds ({earlier.length})</summary>{earlier.map((d) => card(d))}</details>}
      {!trading && now.length === 0 && earlier.length === 0 && (
        <p className="empty">No deals yet. You can make them in the Deals phase, after crates are packed.</p>
      )}
    </div>
  );
}
