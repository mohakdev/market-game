/** Where everything stands. Two arrangements of the same port: one row for wide slots, several for tall ones. */
import { fitZoom, toGrid, toWorld } from './iso.ts';
import type { Box, Vec } from './iso.ts';

export interface Layout {
  kind: 'wide' | 'tall';
  /** Ground point of each stall, in seat order. */
  stalls: Vec[];
  /** Where each merchant's crate waits for customs, in seat order. */
  yard: Vec[];
  /** Middle of the gateway. Crates pass through it down-right to the ship. */
  gate: Vec;
  /** Where the officer stands on duty. */
  officer: Vec;
  /** Where the officer's name goes. */
  badge: Vec;
  /** Middle of the moored cargo ship. */
  ship: Vec;
  /** Where crates vanish into its hold. */
  hold: Vec;
  /** What the camera must always show. */
  bounds: Box;
  /** Last tile of the dock along each axis. Water lies beyond them. */
  dock: { gx1: number; gy1: number };
}

const SPACING = 106;

export function wideLayout(n: number): Layout {
  const half = ((n - 1) * SPACING) / 2;
  const stalls = Array.from({ length: n }, (_, i) => ({ x: i * SPACING - half - 60, y: i % 2 ? 10 : -10 }));
  const yard = stalls.map((s) => ({ x: s.x + 24, y: s.y + 84 }));
  const gate = { x: half + 88, y: 62 };
  return finish('wide', stalls, yard, gate, { x: gate.x - 4, y: gate.y - 162 }, { x0: -half - 124, y0: -104, x1: gate.x + 84, y1: 122 });
}

export function tallLayout(n: number): Layout {
  const perRow = n <= 4 ? 2 : 3;
  const half = ((perRow - 1) * SPACING) / 2;
  const rowGap = 134;
  const stalls = Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / perRow);
    return { x: (i % perRow) * SPACING - half - 26 + row * 40, y: row * rowGap + (i % perRow) * 8 };
  });
  const lastRow = Math.ceil(n / perRow) - 1;
  const yard = stalls.map((s, i) => ({ x: s.x + 2, y: lastRow * rowGap + 98 + Math.floor(i / perRow) * 74 }));
  const gate = { x: half + 34, y: lastRow * rowGap + 98 + lastRow * 74 + 116 };
  return finish('tall', stalls, yard, gate, { x: gate.x - 150, y: gate.y - 26 }, { x0: -half - 82, y0: -106, x1: half + 104, y1: gate.y + 62 });
}

function finish(kind: Layout['kind'], stalls: Vec[], yard: Vec[], gate: Vec, badge: Vec, bounds: Box): Layout {
  const g = toGrid(gate.x, gate.y);
  const front = Math.max(...yard.map((p) => toGrid(p.x, p.y).gy), g.gy);
  const gx1 = Math.round(g.gx + 1.4);
  const ship = toWorld(gx1 + 2.3, g.gy);
  return {
    kind, stalls, yard, gate, badge, bounds, ship,
    officer: { x: gate.x - 68, y: gate.y + 4 },
    hold: { x: ship.x, y: ship.y - 34 },
    dock: { gx1, gy1: Math.round(front + 1.8) },
  };
}

/** Whichever arrangement shows bigger. */
export function chooseLayout(n: number, w: number, h: number): Layout {
  const wide = wideLayout(n);
  const tall = tallLayout(n);
  return fitZoom(wide.bounds, w, h) >= fitZoom(tall.bounds, w, h) ? wide : tall;
}
