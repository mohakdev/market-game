/** 2:1 isometric maths. World units are pixels at zoom 1; one tile is 64 x 32. */
export interface Vec { x: number; y: number }
export interface Box { x0: number; y0: number; x1: number; y1: number }

export const HALF_W = 32;
export const HALF_H = 16;

/** Grid (gx runs down-right, gy runs down-left, z runs up) to world. */
export const toWorld = (gx: number, gy: number, z = 0): Vec => ({
  x: (gx - gy) * HALF_W,
  y: (gx + gy) * HALF_H - z,
});

export const toGrid = (x: number, y: number): { gx: number; gy: number } => ({
  gx: (x / HALF_W + y / HALF_H) / 2,
  gy: (y / HALF_H - x / HALF_W) / 2,
});

/** Things lower on screen stand in front. `bias` separates parts standing on the same spot. */
export const depthOf = (y: number, bias = 0) => y + bias;

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/** Progress of `t` through the window [from, to], clamped to 0..1. */
export const span = (t: number, from: number, to: number) => clamp((t - from) / (to - from));

export const ease = {
  inOut: (t: number) => t * t * (3 - 2 * t),
  out: (t: number) => 1 - (1 - t) ** 3,
  in: (t: number) => t * t * t,
  back: (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2,
};

/** Points of a walk that follows the two ground axes, like everything else on a dock. */
export function isoPath(from: Vec, to: Vec): Vec[] {
  const { gy } = toGrid(to.x - from.x, to.y - from.y);
  const turn = toWorld(0, gy);
  const corner = { x: from.x + turn.x, y: from.y + turn.y };
  const near = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y) < 1;
  return near(corner, from) || near(corner, to) ? [from, to] : [from, corner, to];
}

export const pathLength = (path: Vec[]) =>
  path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i]!.x, p.y - path[i]!.y), 0);

/** Point at fraction `t` of a path's length. */
export function along(path: Vec[], t: number): Vec {
  let left = clamp(t) * pathLength(path);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= len && len > 0) return { x: lerp(a.x, b.x, left / len), y: lerp(a.y, b.y, left / len) };
    left -= len;
  }
  return path[path.length - 1]!;
}

export interface Camera { x: number; y: number; zoom: number }

export const fitZoom = (box: Box, w: number, h: number, maxZoom = 2.2) =>
  Math.max(0.05, Math.min(w / (box.x1 - box.x0), h / (box.y1 - box.y0), maxZoom));

/** Camera that shows all of `box` in a w x h view, centred. */
export const fitCamera = (box: Box, w: number, h: number): Camera => ({
  x: (box.x0 + box.x1) / 2,
  y: (box.y0 + box.y1) / 2,
  zoom: fitZoom(box, w, h),
});

export interface PickTarget { id: string; x: number; y: number; w: number; h: number }

/** The target under a tap. Every target is at least `min` px each way; the nearest centre wins overlaps. */
export function pick(targets: PickTarget[], px: number, py: number, min = 44): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const t of targets) {
    if (Math.abs(px - t.x) > Math.max(t.w, min) / 2 || Math.abs(py - t.y) > Math.max(t.h, min) / 2) continue;
    const d = Math.hypot(px - t.x, py - t.y);
    if (d < bestDistance) {
      best = t.id;
      bestDistance = d;
    }
  }
  return best;
}
