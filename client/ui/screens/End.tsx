import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { GameView, PlayerId } from '@black-market/shared';
import { Chat } from '../chat/Chat.tsx';
import { useUnread } from '../chat/useUnread.ts';
import { GameContext, useUi } from '../context.ts';
import { DealCard } from '../deals/DealCard.tsx';
import { JudgePromises } from '../deals/Judge.tsx';
import { computeAwards } from '../logic/awards.ts';
import { GOOD_NAMES, coinsText, goodsText, listText, whoFrom } from '../logic/names.ts';
import { describeStatus } from '../logic/sentences.ts';
import { buildTimeline, matches } from '../logic/timeline.ts';
import type { CrateEntry, TimelineFilter } from '../logic/timeline.ts';
import { Mark } from '../parts/icons.tsx';
import { Dialog, GoodsRow, PlayerTag } from '../parts/parts.tsx';

const noop = () => {};

export function End({ view }: { view: GameView }) {
  const { client, state } = useUi();
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const [player, setPlayer] = useState<PlayerId | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const chat = useUnread();
  const who = whoFrom(view.you, view.players);
  const rounds = useMemo(() => buildTimeline(view), [view]);
  const awards = useMemo(() => computeAwards(view), [view]);
  const winners = view.winners ?? [];
  const standings = view.players.toSorted((a, b) => (b.coins ?? 0) - (a.coins ?? 0));
  const host = state.hostId === view.you;
  const hostName = state.seats.find((s) => s.playerId === state.hostId)?.name ?? 'the host';
  const title = winners.length === 1
    ? (winners[0] === view.you ? 'You win' : `${who.name(winners[0]!)} wins`)
    : `${listText(winners.map((id) => (id === view.you ? 'you' : who.name(id))))} share the win`;
  const shown = rounds.map((r) => ({ ...r, entries: r.entries.filter((e) => matches(e, filter, player)) }));
  const nothing = shown.every((r) => r.entries.length === 0);

  return (
    <GameContext value={{ view, who, isRevealed: () => true, openPlayer: noop }}>
      <main className="end">
        <header className="end-head">
          <h1>{title[0]!.toUpperCase() + title.slice(1)}</h1>
          <div className="end-actions">
            {host ? <button className="main" onClick={() => client.send({ type: 'playAgain' })}>Play again</button> : <p>{hostName} can start another game.</p>}
            <button className="quiet" onClick={() => setChatOpen(true)}>Chat{chat.total > 0 ? ` (${chat.total} new)` : ''}</button>
            <button className="quiet" onClick={() => client.leave()}>Leave room</button>
          </div>
        </header>
        <div className="end-top">
          <section className="sheet public">
            <h2>Final coins</h2>
            <ol className="standings">
              {standings.map((p) => (
                <li key={p.id} className={winners.includes(p.id) ? 'winner' : ''}><PlayerTag id={p.id} />{winners.includes(p.id) && <span>Winner</span>}<b>{p.coins}</b></li>
              ))}
            </ol>
          </section>
          {awards.length > 0 && <section className="sheet public">
            <h2>Harbour gossip</h2>
            <dl className="awards">
              {awards.map((a) => <div key={a.title}><dt>{a.title}</dt><dd><b>{listText(a.players.map((id) => (id === view.you ? 'You' : who.name(id))))}</b><span>{a.detail}</span></dd></div>)}
            </dl>
          </section>}
        </div>
        <JudgePromises view={view} who={who} />
        <section className="timeline" aria-label="What really happened">
          <h2>What really happened</h2>
          <p className="on-dark">Every crate, deal and promise. Private chats stay private.</p>
          <div className="filters">
            <div role="group" aria-label="Show">
              {([['all', 'Everything'], ['lies', 'Lies'], ['deals', 'Deals']] as const).map(([id, label]) => <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}
            </div>
            <div role="group" aria-label="Player">
              <button aria-pressed={player === null} onClick={() => setPlayer(null)}>All players</button>
              {view.players.map((p, i) => <button key={p.id} aria-pressed={player === p.id} onClick={() => setPlayer(player === p.id ? null : p.id)}><Mark index={i} size={18} />{p.id === view.you ? 'You' : p.name}</button>)}
            </div>
          </div>
          {nothing && <p className="empty">{filter === 'lies' ? 'No lies here. Suspicious.' : 'Nothing matches this filter.'}</p>}
          {shown.map((r) => (r.entries.length > 0 || (filter === 'all' && player === null && r.idle.length > 0)) && (
            <section key={r.round} className="round">
              <h3>Round {r.round}<span>Officer <PlayerTag id={r.officerId} /></span></h3>
              <div className="round-entries">
                {r.entries.map((e) => e.kind === 'crate'
                  ? <CrateTruth key={e.key} entry={e} />
                  : <DealCard key={e.key} who={who} deal={e.deal} status={describeStatus(who, e.deal)}
                      title={<><PlayerTag id={e.deal.parties[0]} /> and <PlayerTag id={e.deal.parties[1]} /></>}>
                      {e.bribe > 0 && <p className="commitment">{coinsText(e.bribe)} reached the officer.</p>}
                    </DealCard>)}
              </div>
              {filter === 'all' && r.idle.length > 0 && player === null && <p className="on-dark small">{listText(r.idle.map((id) => (id === view.you ? 'You' : who.name(id))))} sent nothing.</p>}
            </section>
          ))}
        </section>
      </main>
      {chatOpen && <Dialog title="Chat" onClose={() => setChatOpen(false)}><Chat unread={chat} who={who} players={view.players.map((p) => p.id)} visible marks /></Dialog>}
    </GameContext>
  );
}

function CrateTruth({ entry: e }: { entry: CrateEntry }) {
  let result: ReactNode;
  if (!e.opened) result = e.lie ? `Got away with it. Sold for ${e.revenue}.` : `Never opened. Sold for ${e.revenue}.`;
  else if (e.lie) result = `Caught with ${goodsText(e.seized)}. Fined ${e.fine}. The rest sold for ${e.revenue}.`;
  else result = `Opened and honest. The officer paid ${e.payout}. Sold for ${e.revenue}.`;
  return (
    <article className={`truth ${e.lie ? 'lie' : ''}`}>
      <header><PlayerTag id={e.merchantId} /><span className="deal-status">{e.lie ? 'Lied' : 'Honest'}</span></header>
      <p>Declared {e.items.length} {GOOD_NAMES[e.declared]}{e.lie ? '. Really packed:' : ', and it was:'}</p>
      <GoodsRow items={e.items} declared={e.declared} size={22} />
      <p>{result}</p>
    </article>
  );
}
