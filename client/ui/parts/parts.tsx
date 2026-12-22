import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { Good, PlayerId } from '@black-market/shared';
import { useGame } from '../context.ts';
import { GOOD_NAMES } from '../logic/names.ts';
import { GoodIcon, Icon, Mark } from './icons.tsx';

export function PlayerTag({ id }: { id: PlayerId }) {
  const { view } = useGame();
  const index = view.players.findIndex((p) => p.id === id);
  return (
    <span className="player-tag">
      <Mark index={index} size={22} />
      <span className="player-tag-name">{id === view.you ? 'You' : view.players[index]?.name ?? 'Someone'}</span>
    </span>
  );
}

/** Public paper: everyone has a copy. */
export const PublicSheet = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <section className={`sheet public ${className}`}>{children}</section>
);

/** Private paper: pink, notched, and it always says who can read it. */
export const PrivateSheet = ({ who, children, className = '' }: { who: string; children: ReactNode; className?: string }) => (
  <section className={`sheet private ${className}`}>
    <p className="sheet-who"><Icon name="eye" size={16} />{who}</p>
    {children}
  </section>
);

export function GoodsRow({ items, declared, size = 26 }: { items: readonly Good[]; declared?: Good; size?: number }) {
  return (
    <ul className="goods-row">
      {items.map((g, i) => (
        <li key={i} className={declared && g !== declared ? 'undeclared' : ''}>
          <GoodIcon good={g} size={size} /><span>{GOOD_NAMES[g]}</span>
        </li>
      ))}
    </ul>
  );
}

export const Stamp = ({ honest, land = false }: { honest: boolean; land?: boolean }) => (
  <span className={`stamp ${honest ? 'honest' : 'seized'} ${land ? 'land' : ''}`}>{honest ? 'Honest' : 'Seized'}</span>
);

export function Dialog({ title, onClose, children, wide = false }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} className={`dialog ${wide ? 'wide' : ''}`} aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="dialog-body">
        <header>
          <h2>{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
