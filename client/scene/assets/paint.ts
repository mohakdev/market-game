/** Small Canvas2D helpers for drawing isometric shapes. Coordinates are world units, origin at the asset's anchor. */
import { toWorld } from '../iso.ts';

export type Ctx = CanvasRenderingContext2D;
export type Pt = [number, number];
type Fill = string | CanvasGradient;

export const P = (gx: number, gy: number, z = 0): Pt => {
  const p = toWorld(gx, gy, z);
  return [p.x, p.y];
};

export function poly(ctx: Ctx, pts: Pt[], fill: Fill, stroke?: string, width = 1) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

export function line(ctx: Ctx, a: Pt, b: Pt, color: string, width = 1) {
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

export function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: Fill, stroke?: string, width = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

export function rect(ctx: Ctx, x: number, y: number, w: number, h: number, fill: Fill, radius = 0) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

export function vertical(ctx: Ctx, y0: number, y1: number, ...stops: string[]) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}

export function horizontal(ctx: Ctx, x0: number, x1: number, ...stops: string[]) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}

export function radial(ctx: Ctx, x: number, y: number, r: number, ...stops: [number, string][]) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach(([at, c]) => g.addColorStop(at, c));
  return g;
}

/** Draw on the wall facing down-left (constant gy). u runs right along the wall in px, v runs up. */
export function onLeft(ctx: Ctx, gx0: number, gy: number, draw: () => void) {
  const [x, y] = P(gx0, gy);
  ctx.save();
  ctx.transform(1, 0.5, 0, -1, x, y);
  draw();
  ctx.restore();
}

/** Draw on the wall facing down-right (constant gx), starting from its near corner at gy1. */
export function onRight(ctx: Ctx, gx: number, gy1: number, draw: () => void) {
  const [x, y] = P(gx, gy1);
  ctx.save();
  ctx.transform(1, -0.5, 0, -1, x, y);
  draw();
  ctx.restore();
}

export interface Faces { top: Fill; left: Fill; right: Fill; edge?: string }

/** A solid box over the footprint [gx0, gx1] x [gy0, gy1], from height z0 to z1. */
export function box(ctx: Ctx, gx0: number, gy0: number, gx1: number, gy1: number, z0: number, z1: number, f: Faces) {
  poly(ctx, [P(gx0, gy1, z1), P(gx1, gy1, z1), P(gx1, gy1, z0), P(gx0, gy1, z0)], f.left);
  poly(ctx, [P(gx1, gy1, z1), P(gx1, gy0, z1), P(gx1, gy0, z0), P(gx1, gy1, z0)], f.right);
  poly(ctx, [P(gx0, gy0, z1), P(gx1, gy0, z1), P(gx1, gy1, z1), P(gx0, gy1, z1)], f.top);
  if (f.edge) {
    line(ctx, P(gx0, gy1, z1), P(gx1, gy1, z1), f.edge, 1);
    line(ctx, P(gx1, gy1, z1), P(gx1, gy0, z1), f.edge, 1);
  }
}

/** Path for one of the player shapes, centred, radius r. */
export function shapePath(ctx: Ctx, shape: string, r: number) {
  const ring = (n: number, turn: number, radius: (i: number) => number) => {
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * Math.PI * 2;
      const [x, y] = [Math.cos(a) * radius(i), Math.sin(a) * radius(i)];
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
  };
  ctx.beginPath();
  if (shape === 'circle') ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
  else if (shape === 'square') ctx.rect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
  else if (shape === 'triangle') ring(3, -Math.PI / 2, () => r * 1.12);
  else if (shape === 'diamond') ring(4, -Math.PI / 2, (i) => (i % 2 ? r * 0.8 : r * 1.1));
  else if (shape === 'star') ring(10, -Math.PI / 2, (i) => (i % 2 ? r * 0.5 : r * 1.12));
  else ring(6, 0, () => r);
  ctx.closePath();
}
