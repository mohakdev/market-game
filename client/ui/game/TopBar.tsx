import { useState } from 'react';
import { PHASE_SECONDS } from '@black-market/shared';
import type { Phase } from '@black-market/shared';
import { useGame, useUi } from '../context.ts';
import { useSecondsLeft } from '../hooks.ts';
import { coinsText } from '../logic/names.ts';
import { Icon } from '../parts/icons.tsx';
import { Dialog, PlayerTag } from '../parts/parts.tsx';
import { HowToPlay } from '../parts/HowToPlay.tsx';

export const PHASE_NAMES: Record<Phase, string> = {
  market: 'Market', pack: 'Pack', deals: 'Deals', inspection: 'Inspection', reveal: 'Reveal', finished: 'Final count',
};

export function TopBar({ coins }: { coins: number }) {
  const { view } = useGame();
  const { state } = useUi();
  const [menu, setMenu] = useState(false);
  const left = useSecondsLeft(state.phaseEndsAt);
  const total = view.phase === 'finished' ? 1 : PHASE_SECONDS[view.phase];
  const urgent = left !== null && left <= 10;
  return (
    <header className="topbar">
      <div className="phase">
        <h1>{PHASE_NAMES[view.phase]}</h1>
        <span>Round {view.round} of {view.totalRounds}</span>
      </div>
      <p className="topbar-officer">Officer <PlayerTag id={view.officerId} /></p>
      <div className={`clock ${urgent ? 'urgent' : ''}`} role="timer" aria-label={left === null ? 'No timer' : `${left} seconds left`}>
        <b>{left === null ? 'Paused' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</b>
        {left !== null && <span className="clock-bar" aria-hidden="true"><span style={{ transform: `scaleX(${Math.min(1, left / total)})` }} /></span>}
      </div>
      <p className="purse" aria-label={`You have ${coinsText(coins)}${view.escrow ? ` and ${view.escrow} locked in deals` : ''}`}>
        <b>{coins}</b><span>{view.escrow > 0 ? <><Icon name="lock" size={13} />{view.escrow} locked</> : 'coins'}</span>
      </p>
      <button className="icon-button on-dark" onClick={() => setMenu(true)} aria-label="Menu"><Icon name="menu" size={24} /></button>
      {menu && <Menu onClose={() => setMenu(false)} />}
    </header>
  );
}

export function Menu({ onClose }: { onClose: () => void }) {
  const { client, sound, setSound, hasScene } = useUi();
  const [page, setPage] = useState<'menu' | 'help' | 'leave'>('menu');
  if (page === 'help') return <Dialog title="How to play" onClose={onClose}><HowToPlay /></Dialog>;
  if (page === 'leave') return (
    <Dialog title="Leave this game?" onClose={onClose}>
      <p>A bot takes your seat and plays on with your coins.</p>
      <div className="stack"><button className="main" onClick={onClose}>Stay</button><button className="quiet" onClick={() => client.leave()}>Leave game</button></div>
    </Dialog>
  );
  return (
    <Dialog title="Menu" onClose={onClose}>
      <div className="stack">
        {hasScene && <button className="quiet" role="switch" aria-checked={sound} onClick={() => setSound(!sound)}>Sound is {sound ? 'on' : 'off'}</button>}
        <button className="quiet" onClick={() => setPage('help')}>How to play</button>
        <button className="quiet" onClick={() => setPage('leave')}>Leave game</button>
      </div>
    </Dialog>
  );
}
