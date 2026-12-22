import type { ReactNode } from 'react';
import type { Good } from '@black-market/shared';
import { playerStyle } from '../../contract.ts';

const GOODS_ART: Record<Good, ReactNode> = {
  tea: (<>
    <path d="M5 19C4 10 10 4 20 4c0 10-6 16-15 15Z" fill="#3f8f5b" />
    <path d="M4 21 15 9" stroke="#13213a" strokeWidth="1.6" strokeLinecap="round" />
  </>),
  cloth: (<>
    <path d="M3 7h13v12H3z" fill="#3d6fb4" />
    <path d="M3 11h13M3 15h13" stroke="#13213a" strokeWidth="1.4" />
    <ellipse cx="17" cy="13" rx="4" ry="6" fill="#8fb4e3" stroke="#13213a" strokeWidth="1.4" />
    <path d="M17 11v4" stroke="#13213a" strokeWidth="1.4" strokeLinecap="round" />
  </>),
  spice: (<>
    <path d="M5 11h14l-2 9H7z" fill="#7550b0" />
    <path d="M5 11c2-6 12-6 14 0z" fill="#e0702a" />
    <path d="M4 11h16" stroke="#13213a" strokeWidth="1.6" strokeLinecap="round" />
  </>),
  gems: (<>
    <path d="M7 4h10l5 6-10 11L2 10z" fill="#2aa7b8" />
    <path d="M2 10h20M7 4l5 6 5-6M12 10v11" stroke="#13213a" strokeWidth="1.3" fill="none" strokeLinejoin="round" />
  </>),
  relics: (<>
    <path d="M8 3h8l-1 4c4 2 5 9-1 13h-4c-6-4-5-11-1-13z" fill="#c8952a" />
    <path d="M6.5 12h11M8 3h8M10 20h4" stroke="#13213a" strokeWidth="1.5" strokeLinecap="round" />
    <path d="M8.5 7C4 6 3 11 6.5 12M15.5 7C20 6 21 11 17.5 12" stroke="#13213a" strokeWidth="1.5" fill="none" />
  </>),
};

export const GoodIcon = ({ good, size = 24 }: { good: Good; size?: number }) => (
  <svg className="good-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">{GOODS_ART[good]}</svg>
);

const SHAPES: Record<string, ReactNode> = {
  circle: <circle cx="12" cy="12" r="7" />,
  square: <rect x="5.5" y="5.5" width="13" height="13" />,
  triangle: <path d="M12 4.5 20 18.5H4z" />,
  diamond: <path d="M12 3.5 20 12l-8 8.5L4 12z" />,
  star: <path d="m12 3 2.7 5.9 6.4.7-4.8 4.3 1.4 6.3L12 17l-5.7 3.2 1.4-6.3-4.8-4.3 6.4-.7z" />,
  hexagon: <path d="M8 5h8l4 7-4 7H8l-4-7z" />,
};

/** A player's shape in their colour, on ink so it reads on every paper. */
export function Mark({ index, size = 24 }: { index: number; size?: number }) {
  const style = playerStyle(Math.max(0, index));
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="5" fill="#0b1729" />
      <g fill={style.color}>{SHAPES[style.shape]}</g>
    </svg>
  );
}

const LINE: Record<string, ReactNode> = {
  port: <path d="M12 5v15M5 13c0 4 3 7 7 7s7-3 7-7M8 9h8M12 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z" />,
  deals: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  chat: <path d="M4 5h16v11H11l-4 4v-4H4z" />,
  prices: <path d="M4 19h16M7 16v-5M12 16V6M17 16v-8" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  seal: <><circle cx="12" cy="9" r="6" /><path d="m9 9 2 2 4-4M8.5 14 7 21l5-2.5L17 21l-1.5-7" /></>,
  hand: <path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11 4.5a1.5 1.5 0 0 1 3 0V11 5.5a1.5 1.5 0 0 1 3 0V12 8.5a1.5 1.5 0 0 1 3 0V15c0 4-2.5 6-6 6-4 0-5.5-2-8.5-7 1-1.5 2.5-1 3.5 1z" />,
  lock: <path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />,
  tick: <path d="m5 12.5 4.5 4.5L19 7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  eye: <><path d="M2.5 12C5 7.5 8 5.5 12 5.5s7 2 9.5 6.5c-2.5 4.5-5.5 6.5-9.5 6.5S5 16.5 2.5 12Z" /><circle cx="12" cy="12" r="2.5" /></>,
  badge: <path d="M12 3 5 5.5V12c0 4 3 7 7 9 4-2 7-5 7-9V5.5z" />,
};

export const Icon = ({ name, size = 20 }: { name: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{LINE[name]}</svg>
);
