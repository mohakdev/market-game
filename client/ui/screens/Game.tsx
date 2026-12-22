import { useEffect, useMemo, useRef, useState } from 'react';
import { AUTO_READY_MS } from '@black-market/shared';
import type { GameView, PlayerId } from '@black-market/shared';
import { Chat } from '../chat/Chat.tsx';
import { useUnread } from '../chat/useUnread.ts';
import { GameContext, useUi } from '../context.ts';
import type { InGame } from '../context.ts';
import { DealsPanel } from '../deals/DealsPanel.tsx';
import { DealsOverview, InspectionPanel, MarketPanel, RevealPanel } from '../game/PhasePanels.tsx';
import { PackPanel } from '../game/PackPanel.tsx';
import { PlayerDialog, Players } from '../game/Players.tsx';
import { Prices } from '../game/Prices.tsx';
import { PHASE_NAMES, TopBar } from '../game/TopBar.tsx';
import { usePack } from '../game/usePack.ts';
import { useLatest, useSecondsLeft, useVisibleViewport, useWide } from '../hooks.ts';
import { isStale } from '../logic/draft.ts';
import type { DealDraft } from '../logic/draft.ts';
import { GOOD_NAMES, goodsText, listText, whoFrom } from '../logic/names.ts';
import { crateKey, dealsMade, fullCrateKey, isOfficer, meIn, promiseWarning, waitingFor, wordBroken } from '../logic/round.ts';
import { termsProblem } from '../logic/sentences.ts';
import { Icon } from '../parts/icons.tsx';
import { SceneSlot } from '../parts/SceneSlot.tsx';

type Tab = 'port' | 'deals' | 'chat' | 'prices';

/** Has the player got a message half written? */
const isWriting = () => {
  const box = document.querySelector<HTMLInputElement>('.composer input, .composer textarea');
  return box !== null && (box === document.activeElement || box.value !== '');
};

export function Game({ view, isRevealed }: { view: GameView; isRevealed: (id: PlayerId) => boolean }) {
  const { act, setPickable, onPick } = useUi();
  const wide = useWide();
  const keyboard = useVisibleViewport();
  const { phase, round, you } = view;
  const [tab, setTab] = useState<Tab>(phase === 'deals' && !wide ? 'deals' : 'port');
  const [rail, setRail] = useState<'chat' | 'deals'>('chat');
  const [draft, setDraft] = useState<DealDraft | null>(null);
  const [selected, setSelected] = useState<PlayerId | null>(null);
  const [dialog, setDialog] = useState<PlayerId | null>(null);
  const [busy, setBusy] = useState(false);
  const chat = useUnread();
  const pack = usePack(view);
  const panelRef = useRef<HTMLDivElement>(null);

  // Follow the action, but never pull someone out of a chat they are typing in.
  const lastPhase = useRef(phase);
  useEffect(() => {
    if (lastPhase.current === phase) return;
    lastPhase.current = phase;
    setSelected(null);
    setDraft(null);
    setBusy(false);
    panelRef.current?.scrollTo({ top: 0 });
    setTab((t) => (t === 'chat' && isWriting() ? t : phase === 'deals' ? 'deals' : 'port'));
  }, [phase]);

  const officer = isOfficer(view);
  const opened = view.players.filter((p) => p.crate?.opened);
  const opening = phase === 'inspection' && opened.some((p) => !isRevealed(p.id));
  const canOpen = phase === 'inspection' && officer && !opening && opened.length < view.inspectionsAllowed;
  const pickable = canOpen ? view.players.filter((p) => p.crate && !p.crate.opened).map((p) => p.id) : [];
  const pickKey = pickable.join();
  useEffect(() => { setPickable(pickKey ? pickKey.split(',') : []); }, [pickKey, setPickable]);
  const pick = useLatest((id: PlayerId) => (pickable.includes(id) ? setSelected(id) : setDialog(id)));
  useEffect(() => {
    onPick.current = (id) => pick.current(id);
    return () => { onPick.current = null; setPickable([]); };
  }, [onPick, pick, setPickable]);

  const game = useMemo((): InGame => ({ view, who: whoFrom(you, view.players), isRevealed, openPlayer: setDialog }), [view, you, isRevealed]);
  const { who } = game;
  const incoming = view.deals.filter((d) => d.status === 'open' && d.offeredBy !== you).length;

  const startDeal = (id: PlayerId) => { setDraft({ to: id, terms: [], counters: null }); setTab('deals'); setDialog(null); };
  const openChat = (id: PlayerId) => { chat.setChannel(id); setTab('chat'); setRail('chat'); setDialog(null); };

  const run = async (work: () => Promise<unknown>) => { setBusy(true); try { await work(); } finally { setBusy(false); } };

  // People forget to press Ready, so a full crate does it for them after a pause to check the declaration.
  const fullKey = fullCrateKey(view, pack.crate, pack.error);
  const latestKey = useLatest(fullKey);
  // The crate you last pressed Ready or Not ready on. It is never readied for you again unless it changes.
  const [settledKey, setSettledKey] = useState<string | null>(null);
  const [autoReadyAt, setAutoReadyAt] = useState<number | null>(null);
  const autoReadyIn = useSecondsLeft(autoReadyAt);
  useEffect(() => {
    if (fullKey === null || fullKey === settledKey) return;
    setAutoReadyAt(Date.now() + AUTO_READY_MS);
    const timer = setTimeout(() => void run(async () => {
      setSettledKey(fullKey);
      if (!(await pack.idle()) || latestKey.current !== fullKey) return;
      await act({ type: 'setReady', ready: true, during: { round, phase } });
    }), AUTO_READY_MS);
    return () => { clearTimeout(timer); setAutoReadyAt(null); };
  }, [fullKey, settledKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const actions = (() => {
    const me = meIn(view);
    const waiting = waitingFor(view);
    const others = waiting.filter((id) => id !== you).map(who.name);
    const waitText = others.length === 0 ? '' : `Waiting for ${others.length > 3 ? `${others.length} players` : listText(others)}`;
    const setReady = (ready: boolean) => () => void run(async () => {
      if (phase === 'pack') setSettledKey(crateKey(round, pack.crate));
      // If the last change was refused, let them see it before they finish.
      if (phase === 'pack' && !(await pack.idle())) return;
      await act({ type: 'setReady', ready, during: { round, phase } });
    });

    if (phase === 'deals' && draft && (wide || tab === 'deals')) {
      const problem = isStale(view, draft) ? 'That offer has changed.' : termsProblem(draft.terms, { you, coins: me.coins, promisedPct: view.salesPromisedPct });
      return {
        note: problem ?? '',
        primary: {
          label: `${draft.counters ? 'Send counter-offer' : 'Send offer'}`, disabled: !!problem,
          run: () => void run(async () => {
            const terms = draft.terms;
            const ok = await act(draft.counters ? { type: 'counterDeal', ...draft.counters, terms } : { type: 'offerDeal', to: draft.to, terms });
            if (ok) { setDraft(null); panelRef.current?.scrollTo({ top: 0 }); }
          }),
        },
        secondary: { label: 'Cancel', run: () => setDraft(null) },
      };
    }
    if (phase === 'inspection') {
      if (!officer) return { note: opening ? 'A crate is being opened' : `${who.name(view.officerId)} is choosing what to open` };
      const finish = { label: 'Finish inspection', run: setReady(true) };
      const warning = promiseWarning(view, selected, who.name);
      if (opening) return { note: '', primary: { label: 'Opening the crate', disabled: true, run: () => {} } };
      if (me.ready) return { note: 'Inspection finished' };
      if (canOpen && pickable.length > 0) {
        return {
          note: warning ?? (selected ? '' : 'Pick a crate, or finish here.'),
          primary: {
            label: selected ? `Open ${who.name(selected)}'s crate` : 'Open a crate', disabled: !selected,
            run: () => void run(async () => { if (selected && await act({ type: 'inspectCrate', crateOf: selected })) setSelected(null); }),
          },
          secondary: finish,
        };
      }
      return { note: warning ?? '', primary: finish };
    }
    if (phase === 'pack' && officer) return { note: waitText || 'All crates are packed' };
    if (me.ready) return { note: waitText || (phase === 'deals' ? 'Deals are closing. You can still answer offers.' : 'Everyone is ready'), secondary: { label: 'Not ready yet', run: setReady(false) } };
    const label =
      phase === 'market' ? 'Ready'
      : phase === 'pack' ? (pack.crate.items.length ? 'Done packing' : 'Send nothing')
      : phase === 'deals' ? 'Done dealing'
      : round === view.totalRounds ? 'See the final count' : 'Ready for next round';
    const note = autoReadyIn === null ? waitText : `Crate full. Ready in ${Math.max(1, autoReadyIn)}, unless you change it.`;
    return { note, primary: { label, run: setReady(true), quiet: phase === 'pack' && pack.crate.items.length === 0 } };
  })();

  const phasePanel =
    phase === 'market' ? <MarketPanel />
    : phase === 'pack' ? <PackPanel pack={pack} />
    : phase === 'deals' ? (wide ? <DealsPanel draft={draft} setDraft={setDraft} /> : <DealsOverview incoming={incoming} onDeals={() => setTab('deals')} onDeal={startDeal} />)
    : phase === 'inspection' ? <InspectionPanel selected={selected} select={setSelected} />
    : <RevealPanel />;
  const chatPanel = (visible: boolean) => <Chat unread={chat} who={who} players={view.players.map((p) => p.id)} visible={visible} marks />;
  const showDealsTab = rail === 'deals' && phase !== 'deals';

  return (
    <GameContext value={game}>
      <div className={`game ${wide ? 'wide' : 'narrow'} ${keyboard && !wide ? 'typing' : ''}`} data-phase={phase} data-tab={wide ? 'all' : tab}>
        <TopBar coins={phase === 'pack' ? pack.coins : meIn(view).coins} />
        <aside className="side"><Players />{wide && <Prices />}</aside>
        <main className="centre">
          <SceneSlot className="game-scene" />
          {!wide && tab === 'chat' && !meIn(view).ready && (phase === 'pack' ? !officer : phase === 'inspection' && officer) && (
            <button className="main offer-alert" onClick={() => setTab('port')}>{officer ? 'Choose crates to open' : 'Pack your crate'}</button>
          )}
          <div className="panel" ref={panelRef} key={wide ? 'wide' : tab}>
            {wide || tab === 'port' ? phasePanel
              : tab === 'deals' ? <DealsPanel draft={draft} setDraft={setDraft} />
              : tab === 'prices' ? <Prices />
              : chatPanel(true)}
          </div>
          {(wide || tab !== 'chat') && (
            <footer className={`action-bar ${'primary' in actions && 'secondary' in actions ? 'two' : ''}`}>
              {actions.note && <p>{actions.note}</p>}
              {'secondary' in actions && actions.secondary && <button className="quiet" disabled={busy} onClick={actions.secondary.run}>{actions.secondary.label}</button>}
              {'primary' in actions && actions.primary && <button className={'quiet' in actions.primary && actions.primary.quiet ? 'quiet' : 'main'} disabled={busy || ('disabled' in actions.primary && actions.primary.disabled)} onClick={actions.primary.run}>{actions.primary.label}</button>}
            </footer>
          )}
        </main>
        {wide && (
          <aside className="rail">
            {phase !== 'deals' && <div className="rail-tabs" role="tablist" aria-label="Side panel">
              <button role="tab" aria-selected={!showDealsTab} onClick={() => setRail('chat')}>Chat{chat.total > 0 && <b className="count">{chat.total}</b>}</button>
              <button role="tab" aria-selected={showDealsTab} onClick={() => setRail('deals')}>Your deals</button>
            </div>}
            {showDealsTab ? <div className="panel"><DealsPanel draft={null} setDraft={() => {}} /></div> : chatPanel(true)}
          </aside>
        )}
        {!wide && (
          <nav className="tabbar" aria-label="Views">
            {([['port', 'Port', 0], ['deals', 'Deals', incoming], ['chat', 'Chat', chat.total], ['prices', 'Prices', 0]] as const).map(([id, label, count]) => (
              <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
                <Icon name={id} size={22} /><span>{label}</span>{count > 0 && <b className="count" aria-label={`${count} new`}>{count}</b>}
              </button>
            ))}
          </nav>
        )}
        <Announcer view={view} isRevealed={isRevealed} />
        {dialog && <PlayerDialog id={dialog} onClose={() => setDialog(null)} onChat={() => openChat(dialog)} onDeal={() => startDeal(dialog)} />}
      </div>
    </GameContext>
  );
}

/** Speaks phase changes and opened crates to screen readers. */
function Announcer({ view, isRevealed }: { view: GameView; isRevealed: (id: PlayerId) => boolean }) {
  const who = whoFrom(view.you, view.players);
  const phaseText = `${PHASE_NAMES[view.phase]}, round ${view.round}. ${view.officerId === view.you ? 'You are' : `${who.name(view.officerId)} is`} the customs officer.`;
  const found = view.phase === 'inspection'
    ? view.players.filter((p) => p.crate?.items && isRevealed(p.id)).map((p) => `${p.name}'s crate was opened. It held ${goodsText(p.crate!.items!)}, declared as ${GOOD_NAMES[p.crate!.declared]}.`)
    : [];
  const broken = view.phase === 'reveal' ? wordBroken(view) : null;
  return <div className="visually-hidden" aria-live="polite"><p>{phaseText}</p>{dealsMade(view, who.name).map((t, i) => <p key={`deal${i}`}>{t}</p>)}{found.map((t) => <p key={t}>{t}</p>)}{broken && <p>{who.name(broken.playerId)} broke a promise and lost all their coins.</p>}</div>;
}
