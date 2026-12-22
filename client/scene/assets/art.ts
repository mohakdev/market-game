/**
 * Every drawn asset. `w`/`h` are world units, `ax`/`ay` is the anchor from the top left:
 * for things that stand on the ground, the middle of their footprint.
 * "Tinted" assets are drawn in greys and coloured per player by the scene.
 */
import { P, box, ellipse, horizontal, line, onLeft, onRight, poly, radial, rect, shapePath, vertical } from './paint.ts';
import type { Ctx, Pt } from './paint.ts';

export interface ArtDef {
  w: number;
  h: number;
  ax: number;
  ay: number;
  /** Drawn at this many pixels per world unit. */
  sharp: number;
  draw(ctx: Ctx): void;
}

const small = (w: number, h: number, ax: number, ay: number, draw: ArtDef['draw']): ArtDef => ({ w, h, ax, ay, sharp: 4, draw });
const big = (w: number, h: number, ax: number, ay: number, draw: ArtDef['draw']): ArtDef => ({ w, h, ax, ay, sharp: 2, draw });
const centred = (size: number, draw: ArtDef['draw']) => small(size, size, size / 2, size / 2, draw);

const INK = '#0b1720';
const LAMP = '#ffc66e';

// ------------------------------------------------------------------ ground

function plankTile(shades: [string, string, string, string]) {
  return big(66, 34, 33, 17, (ctx) => {
    for (let i = 0; i < 4; i++) {
      const a = -0.5 + i / 4;
      const b = a + 0.25;
      poly(ctx, [P(-0.52, a - 0.01), P(0.52, a - 0.01), P(0.52, b + 0.01), P(-0.52, b + 0.01)], shades[i]!);
      line(ctx, P(-0.5, b), P(0.5, b), 'rgba(6,16,22,.5)', 0.8);
      line(ctx, P(-0.5, a + 0.03), P(0.5, a + 0.03), 'rgba(170,205,205,.055)', 0.7);
    }
  });
}

const stoneTile = (base: string, dark: string) => big(66, 34, 33, 17, (ctx) => {
  poly(ctx, [P(-0.52, -0.52), P(0.52, -0.52), P(0.52, 0.52), P(-0.52, 0.52)], base);
  poly(ctx, [P(-0.48, -0.48), P(-0.02, -0.48), P(-0.02, 0.48), P(-0.48, 0.48)], dark);
  line(ctx, P(-0.5, 0), P(0, 0), 'rgba(6,16,22,.45)', 0.8);
  line(ctx, P(0, -0.5), P(0, 0.5), 'rgba(6,16,22,.45)', 0.8);
  line(ctx, P(0, 0.22), P(0.5, 0.22), 'rgba(6,16,22,.35)', 0.8);
  line(ctx, P(-0.5, 0.5), P(0.5, 0.5), 'rgba(6,16,22,.45)', 0.8);
  line(ctx, P(-0.5, -0.48), P(0.5, -0.48), 'rgba(180,215,220,.07)', 0.8);
});

/** One tile of quay wall, anchored at its left end. `right` faces down-right, otherwise down-left. */
const quay = (right: boolean) => big(35, 68, 1, right ? 18 : 2, (ctx) => {
  ctx.transform(1, right ? -0.5 : 0.5, 0, 1, 0, 0);
  rect(ctx, 0, 0, 32.6, 48, vertical(ctx, 0, 48, right ? '#1c2c33' : '#27383d', right ? '#0b161d' : '#101e25'));
  rect(ctx, 5, 4, 6, 44, horizontal(ctx, 5, 11, '#3a4a4c', '#1a262b'));
  rect(ctx, 21, 4, 6, 44, horizontal(ctx, 21, 27, '#334246', '#162227'));
  rect(ctx, 0, 0, 32.6, 5, right ? '#34474b' : '#56645f');
  rect(ctx, 0, 16, 32.6, 3, 'rgba(120,150,150,.16)');
  rect(ctx, 0, 40, 32.6, 1.4, 'rgba(120,200,205,.4)');
});

// --------------------------------------------------------------- buildings

function windows(ctx: Ctx, us: number[], v: number, lit: boolean[], w = 12, h = 15) {
  us.forEach((u, i) => {
    rect(ctx, u - 1.5, v - 1.5, w + 3, h + 3, '#0c1820');
    rect(ctx, u, v, w, h, lit[i] ? vertical(ctx, v, v + h, '#ffdc92', '#e8913f') : '#16303c');
    rect(ctx, u + w / 2 - 0.6, v, 1.2, h, '#0c1820');
    rect(ctx, u, v + h / 2, w, 1.2, '#0c1820');
  });
}

interface Shed { L: number; D: number; H: number; roof: number; wall: [string, string]; tiles: [string, string]; door: number; lit: boolean[] }

/** A gabled warehouse, long side facing down-left. */
function shed({ L, D, H, roof, wall, tiles, door, lit }: Shed): ArtDef {
  const w = (L + D) * 32 + 30;
  const h = (L + D) * 16 + H + roof + 24;
  return big(w, h, ((D + 0) * 32 + 15) + ((L - D) * 16), h - (L + D) * 8 - 8, (ctx) => {
    const [cx, cy] = P(L / 2, D / 2);
    ctx.translate(-cx, -cy);
    box(ctx, 0, 0, L, D, 0, H, { top: '#000', left: vertical(ctx, -H, 60, wall[0], '#14232d'), right: wall[1] });
    poly(ctx, [P(L, D, H), P(L, D / 2, H + roof), P(L, 0, H)], wall[1]);
    onLeft(ctx, 0, D, () => {
      for (let u = 8; u < L * 32; u += 8) rect(ctx, u, 0, 0.8, H, 'rgba(4,12,18,.28)');
      rect(ctx, 0, 0, L * 32, 7, 'rgba(6,14,20,.55)');
      const dx = door * 32;
      rect(ctx, dx - 3, 0, 46, 47, '#0b161e');
      rect(ctx, dx, 0, 40, 44, '#3b2f2b');
      for (let u = 5; u < 40; u += 7) rect(ctx, dx + u, 0, 0.9, 44, '#241c1b');
      ctx.save();
      ctx.strokeStyle = '#57443a';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(dx + 2, 2, 17, 40);
      ctx.strokeRect(dx + 21, 2, 17, 40);
      ctx.restore();
      windows(ctx, lit.map((_, i) => (i + 0.5) * ((L * 32) / lit.length) - 6), H - 25, lit);
    });
    onRight(ctx, L, D, () => {
      for (let u = 8; u < D * 32; u += 8) rect(ctx, u, 0, 0.8, H, 'rgba(4,12,18,.3)');
      ctx.save();
      ctx.translate(D * 16, H + roof * 0.32);
      ellipse(ctx, 0, 0, 7, 7, '#0c1820');
      ellipse(ctx, 0, 0, 5, 5, lit[0] ? '#f0a552' : '#17313d');
      ctx.restore();
    });
    // Roof, overhanging, with courses of slate.
    const o = 0.16;
    const ridge = H + roof;
    poly(ctx, [P(-o, D / 2, ridge), P(L + o, D / 2, ridge), P(L + o, 0 - o, H - 5), P(-o, -o, H - 5)], tiles[1]);
    const front: Pt[] = [P(-o, D / 2, ridge), P(L + o, D / 2, ridge), P(L + o, D + o, H - 6), P(-o, D + o, H - 6)];
    poly(ctx, front, tiles[0]);
    const rows = 7;
    for (let r = 1; r < rows; r++) {
      const t = r / rows;
      const gy = D / 2 + (D / 2 + o) * t;
      const z = ridge - (roof + 6) * t;
      line(ctx, P(-o, gy, z), P(L + o, gy, z), 'rgba(4,12,20,.38)', 1);
      for (let k = 0; k < L * 2; k++) {
        if ((k * 7 + r * 5) % 11 < 2) {
          const gx = k / 2;
          poly(ctx, [P(gx, gy, z), P(gx + 0.5, gy, z), P(gx + 0.5, gy + 0.12, z - 3.4), P(gx, gy + 0.12, z - 3.4)], 'rgba(150,195,205,.09)');
        }
      }
    }
    line(ctx, P(-o, D / 2, ridge), P(L + o, D / 2, ridge), '#5e7f8b', 2);
    line(ctx, P(-o, D + o, H - 6), P(L + o, D + o, H - 6), '#0c1922', 2.4);
    line(ctx, P(L + o, D + o, H - 6), P(L + o, D / 2, ridge), '#3f5c69', 2.4);
    line(ctx, P(L + o, D / 2, ridge), P(L + o, -o, H - 5), '#1c323e', 2.4);
  });
}

function crane(ctx: Ctx) {
  const beam = (a: Pt, b: Pt, w = 3) => line(ctx, a, b, '#2f4d57', w);
  box(ctx, -0.6, -0.6, 0.6, 0.6, 0, 10, { top: '#34505a', left: '#223a44', right: '#172a34' });
  const legs: Pt[] = [P(-0.4, 0.4, 10), P(0.4, 0.4, 10), P(0.4, -0.4, 10)];
  const tops: Pt[] = [P(-0.25, 0.25, 120), P(0.25, 0.25, 120), P(0.25, -0.25, 120)];
  legs.forEach((l, i) => beam(l, tops[i]!));
  for (let i = 0; i < 5; i++) {
    const at = (k: number, t: number): Pt => [
      legs[k]![0] + (tops[k]![0] - legs[k]![0]) * t, legs[k]![1] + (tops[k]![1] - legs[k]![1]) * t,
    ];
    beam(at(0, i / 5), at(1, (i + 1) / 5), 1.6);
    beam(at(1, i / 5), at(2, (i + 1) / 5), 1.6);
  }
  box(ctx, -0.45, -0.45, 0.45, 0.45, 118, 142, { top: '#4b6a72', left: '#2f4b55', right: '#1f3540' });
  onLeft(ctx, -0.45, 0.45, () => rect(ctx, 6, 124, 14, 11, LAMP));
  const tip: Pt = [104, -182];
  beam([4, -140], tip, 4);
  beam([4, -128], tip, 2.4);
  line(ctx, [-6, -158], tip, '#24404a', 1.2);
  line(ctx, tip, [104, -104], '#5b7780', 1);
  ellipse(ctx, 104, -101, 3, 4, '#8b6a3a');
  ellipse(ctx, 104, -183, 2.6, 2.6, '#ff6b5c');
}

// ------------------------------------------------------------------- ships

/** Hull seen from its right side, bow towards the viewer (down-left). */
function hull(ctx: Ctx, half: number, stern: number, bow: number, side: number, c: { hull: string; dark: string; trim: string; deck: string }) {
  const steps = 10;
  const right: Pt[] = [];
  const left: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const width = half * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.55) / 0.45) ** 2));
    right.push([width, stern + (bow - stern) * t]);
    left.push([-width, stern + (bow - stern) * t]);
  }
  const sheer = (gy: number) => side + 7 * Math.max(0, (gy - (stern + bow) / 2) / (bow - stern)) * 2;
  const up = (p: Pt[], add = 0) => p.map(([x, y]) => P(x, y, sheer(y) + add));
  const water = (p: Pt[]) => p.map(([x, y]) => P(x * 0.8, y - (y > (stern + bow) / 2 ? 0.25 : 0), 0));
  const leftFront = left.slice(5);
  poly(ctx, [...up(leftFront), ...water(leftFront).reverse()], c.dark);
  poly(ctx, [...up(right), ...water(right).reverse()], c.hull);
  poly(ctx, [...right.map(([x, y]) => P(x * 0.83, y - (y > 0 ? 0.2 : 0), 6)), ...water(right).reverse()], '#5a2b2b');
  poly(ctx, [...up(right), ...up(left).reverse()], c.trim);
  poly(ctx, [
    ...right.map(([x, y]) => P(x * 0.88, y * 0.96, sheer(y) - 3)), ...left.map(([x, y]) => P(x * 0.88, y * 0.96, sheer(y) - 3)).reverse(),
  ], c.deck);
  const rail = up(right, -7);
  rail.slice(1).forEach((p, i) => line(ctx, rail[i]!, p, 'rgba(255,205,130,.35)', 1.4));
}

function ship(ctx: Ctx) {
  hull(ctx, 1.35, -4.4, 4.6, 34, { hull: '#1d3f4e', dark: '#285263', trim: '#7d6446', deck: '#4a4038' });
  for (let y = -3.6; y < 2.6; y += 0.9) ellipse(ctx, ...P(1.24, y, 20), 2.4, 3, '#ffcf80', '#0d1d26', 1.4);
  const wood = { top: '#6d5a45', left: '#54432f', right: '#3a2f25' };
  // Open cargo hatch.
  box(ctx, -0.7, -0.6, 0.7, 1.1, 31, 37, wood);
  poly(ctx, [P(-0.55, -0.45, 37), P(0.55, -0.45, 37), P(0.55, 0.95, 37), P(-0.55, 0.95, 37)], '#0a1319');
  poly(ctx, [P(-0.55, 0.3, 37), P(0.55, -0.45, 37), P(0.55, 0.95, 37), P(-0.55, 0.95, 37)], 'rgba(255,180,90,.12)');
  // Wheelhouse and funnel at the stern.
  box(ctx, -0.95, -3.7, 0.95, -1.7, 31, 60, { top: '#33525e', left: '#c9bda0', right: '#857c6b' });
  onLeft(ctx, -0.95, -1.7, () => windows(ctx, [6, 24, 42], 40, [true, true, true], 11, 11));
  onRight(ctx, 0.95, -1.7, () => windows(ctx, [8, 28, 48], 40, [true, false, true], 10, 11));
  box(ctx, -1.1, -3.85, 1.1, -1.55, 60, 64, { top: '#3b5c69', left: '#27424e', right: '#1a303a', edge: '#58808d' });
  const [fx, fy] = P(0, -2.9, 64);
  rect(ctx, fx - 9, fy - 40, 18, 42, horizontal(ctx, fx - 9, fx + 9, '#c4553f', '#ee7d59', '#6f2c28'), 2);
  rect(ctx, fx - 9, fy - 32, 18, 7, horizontal(ctx, fx - 9, fx + 9, '#cfc3a5', '#fff0cd', '#857c6b'));
  ellipse(ctx, fx, fy - 40, 9, 4, '#16222a', '#d4694e', 1.4);
  // Mast, boom and rigging.
  const [mx, my] = P(0, 1.9, 34);
  rect(ctx, mx - 2, my - 118, 4, 120, horizontal(ctx, mx - 2, mx + 2, '#8a6f50', '#493a2d'));
  line(ctx, [mx, my - 112], P(0, 4.2, 40), 'rgba(160,190,190,.4)', 0.8);
  line(ctx, [mx, my - 112], P(0.9, -1.6, 62), 'rgba(160,190,190,.4)', 0.8);
  line(ctx, [mx, my - 40], P(0.2, -0.9, 104), '#7a6248', 2.6);
  ellipse(ctx, mx, my - 116, 3, 3, '#ffe0a0');
}

function boat(ctx: Ctx) {
  hull(ctx, 0.5, -1.3, 1.3, 11, { hull: '#50392c', dark: '#6b4c38', trim: '#a37a55', deck: '#2d231d' });
  line(ctx, P(-0.4, -0.3, 10), P(0.4, -0.3, 10), '#8a6748', 3);
  line(ctx, P(-0.35, 0.45, 11), P(0.35, 0.45, 11), '#8a6748', 3);
  line(ctx, P(0, -0.9, 10), P(0, -0.9, 32), '#4b3a2c', 1.8);
  ellipse(ctx, ...P(0, -0.9, 33), 3.2, 4, LAMP, '#33261c', 1);
}

// ----------------------------------------------------------- dock furniture

function lantern(ctx: Ctx) {
  ellipse(ctx, 0, 0, 7, 3.5, '#0f1d25');
  rect(ctx, -3.5, -7, 7, 7, '#2a3f49', 1);
  rect(ctx, -1.5, -62, 3, 58, horizontal(ctx, -1.5, 1.5, '#4a6570', '#1a2b34'));
  line(ctx, [0, -60], [12, -64], '#3b5560', 2.4);
  line(ctx, [0, -50], [8, -62], '#2b434d', 1.4);
  line(ctx, [12, -64], [12, -59], '#3b5560', 1.4);
  poly(ctx, [[6, -56], [12, -61], [18, -56]], '#1b2c35');
  poly(ctx, [[7.5, -56], [16.5, -56], [15, -44], [9, -44]], vertical(ctx, -56, -44, '#fff3c9', '#ffb348'), '#1b2c35', 1.4);
  rect(ctx, 8, -44, 8, 2, '#1b2c35');
}

function barrel(ctx: Ctx) {
  ellipse(ctx, 0, 0, 12, 6, '#23190f');
  ctx.beginPath();
  ctx.moveTo(-10, -25);
  ctx.quadraticCurveTo(-15, -12, -11, 0);
  ctx.quadraticCurveTo(0, 7, 11, 0);
  ctx.quadraticCurveTo(15, -12, 10, -25);
  ctx.closePath();
  ctx.fillStyle = horizontal(ctx, -13, 13, '#7b5a3c', '#8f6b48', '#3b2b20');
  ctx.fill();
  for (const y of [-19, -5]) {
    ctx.beginPath();
    ctx.ellipse(0, y, 12.6, 5.6, 0, 0, Math.PI);
    ctx.strokeStyle = '#2d3a40';
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }
  ellipse(ctx, 0, -25, 10, 5, '#a27d55', '#4b3826', 1.4);
}

function sacks(ctx: Ctx) {
  const sack = (x: number, y: number, c: string) => {
    ctx.beginPath();
    ctx.moveTo(x - 12, y);
    ctx.bezierCurveTo(x - 16, y - 14, x - 8, y - 18, x - 3, y - 20);
    ctx.lineTo(x + 3, y - 20);
    ctx.bezierCurveTo(x + 10, y - 18, x + 16, y - 12, x + 12, y);
    ctx.quadraticCurveTo(x, y + 6, x - 12, y);
    ctx.fillStyle = horizontal(ctx, x - 14, x + 14, c, '#4d4a3f');
    ctx.fill();
    poly(ctx, [[x - 4, y - 19], [x + 4, y - 19], [x + 7, y - 25], [x - 6, y - 24]], c);
    line(ctx, [x - 4, y - 19.5], [x + 4, y - 19.5], '#54452f', 2);
  };
  sack(-12, -4, '#98907a');
  sack(12, -3, '#8a836f');
  sack(1, 5, '#a89f87');
}

function rope(ctx: Ctx) {
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(0, -i * 3, 13 - i * 0.6, 6.5, 0, 0, Math.PI * 2);
    ctx.strokeStyle = i % 2 ? '#8d7a57' : '#a8936a';
    ctx.lineWidth = 3.2;
    ctx.stroke();
  }
}

function bollard(ctx: Ctx) {
  ellipse(ctx, 0, 0, 9, 4.5, '#0d1a21');
  rect(ctx, -5, -14, 10, 14, horizontal(ctx, -5, 5, '#54707a', '#1d2f38'));
  ellipse(ctx, 0, -15, 8, 4.4, '#6a8891', '#22363f', 1);
}

// ----------------------------------------------------------------- customs

const STONE = { top: '#93a4a3', left: vertical, right: '#38505a' };

function pillar(ctx: Ctx) {
  box(ctx, -0.32, -0.32, 0.32, 0.32, 0, 9, { top: '#8b9c9b', left: '#5b7075', right: '#344a53' });
  box(ctx, -0.24, -0.24, 0.24, 0.24, 9, 86, { top: '#93a4a3', left: STONE.left(ctx, -86, 0, '#7f9496', '#4b6167'), right: '#30454e' });
  for (let z = 20; z < 84; z += 12) {
    line(ctx, P(-0.24, 0.24, z), P(0.24, 0.24, z), 'rgba(8,20,26,.35)', 0.8);
    line(ctx, P(0.24, 0.24, z), P(0.24, -0.24, z), 'rgba(8,20,26,.35)', 0.8);
  }
  box(ctx, -0.33, -0.33, 0.33, 0.33, 86, 93, { top: '#a7b7b5', left: '#738789', right: '#42585f' });
}

/** Near pillar plus the beam across, reaching back to the far pillar. */
function gateFront(ctx: Ctx) {
  const span = 2.6;
  box(ctx, -0.2, -span, 0.2, 0.05, 78, 90, { top: '#4c6a70', left: '#2e4a52', right: '#22404a' });
  ctx.save();
  pillar(ctx);
  ctx.restore();
  // Sign board on the side facing the dock is hidden, so the crest faces the sea side and is large.
  onRight(ctx, 0.22, 0, () => {
    rect(ctx, 18, 70, 48, 30, '#0d1c24', 4);
    rect(ctx, 20, 72, 44, 26, '#1d4b57', 3);
    ctx.save();
    ctx.translate(42, 85);
    ctx.strokeStyle = '#ffd88f';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 8); ctx.lineTo(0, -8);
    ctx.moveTo(-5, 4); ctx.lineTo(5, 4);
    ctx.moveTo(-9, -3); ctx.quadraticCurveTo(-7, -9, 0, -9); ctx.quadraticCurveTo(7, -9, 9, -3);
    ctx.stroke();
    ellipse(ctx, 0, 9.5, 2, 2, '#ffd88f');
    ctx.restore();
  });
}

function booth(ctx: Ctx) {
  box(ctx, -0.6, -0.6, 0.6, 0.6, 0, 6, { top: '#5b7075', left: '#4b6167', right: '#2b4049' });
  box(ctx, -0.52, -0.52, 0.52, 0.52, 6, 56, { top: '#000', left: vertical(ctx, -56, 10, '#2f6470', '#1f444f'), right: '#173540' });
  onLeft(ctx, -0.52, 0.52, () => {
    rect(ctx, 5, 24, 23, 23, '#0c1a22');
    rect(ctx, 7, 26, 19, 19, vertical(ctx, 26, 45, '#ffb04e', '#ffe2a0'));
    rect(ctx, 15.8, 26, 1.3, 19, '#0c1a22');
    rect(ctx, 3, 20, 27, 4, '#b98d57');
    for (let u = 0; u < 33; u += 11) rect(ctx, u, 9, 5.5, 4, '#d8c79a');
  });
  onRight(ctx, 0.52, 0.52, () => {
    rect(ctx, 8, 6, 17, 38, '#0c1a22');
    rect(ctx, 10, 6, 13, 36, '#2b5661');
    ellipse(ctx, 20, 22, 1.4, 1.4, '#ffd88f');
  });
  poly(ctx, [P(-0.72, 0.72, 55), P(0.72, 0.72, 55), P(0, 0, 80)], '#3f7480');
  poly(ctx, [P(0.72, 0.72, 55), P(0.72, -0.72, 55), P(0, 0, 80)], '#214753');
  line(ctx, P(-0.72, 0.72, 55), P(0.72, 0.72, 55), '#6fa3ad', 1.6);
  ellipse(ctx, 0, -82, 3, 3, '#ffd88f');
}

function desk(ctx: Ctx) {
  const wood = { top: '#8a6646', left: '#69492f', right: '#43301f', edge: '#a98259' };
  box(ctx, -0.5, -0.26, -0.38, 0.26, 0, 20, wood);
  box(ctx, 0.38, -0.26, 0.5, 0.26, 0, 20, wood);
  box(ctx, -0.58, -0.32, 0.58, 0.32, 20, 25, wood);
  poly(ctx, [P(-0.3, -0.18, 26), P(0.12, -0.18, 26), P(0.12, 0.18, 26), P(-0.3, 0.18, 26)], '#efe4c6');
  line(ctx, P(-0.09, -0.18, 26), P(-0.09, 0.18, 26), '#b49f77', 1);
  ellipse(ctx, ...P(0.38, 0, 30), 3.4, 4.4, LAMP, '#33261c', 1);
}

/** Striped barrier, hinge at the anchor, lying along the gateway (up-right). */
function barrier(ctx: Ctx) {
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = P(0, -(i / n) * 2.3);
    const b = P(0, -((i + 1) / n) * 2.3);
    poly(ctx, [[a[0], a[1] - 3], [b[0], b[1] - 3], [b[0], b[1] + 3], [a[0], a[1] + 3]], i % 2 ? '#e9e2cc' : '#cf4f3f');
  }
  ellipse(ctx, 0, 0, 5, 5, '#22363f', '#7d97a0', 1.4);
}

function gangway(ctx: Ctx) {
  poly(ctx, [P(-1.3, -0.5, 0), P(1.3, -0.5, 16), P(1.3, 0.5, 16), P(-1.3, 0.5, 0)], '#6b5239');
  for (let i = 1; i < 12; i++) {
    const t = i / 12;
    line(ctx, P(-1.3 + 2.6 * t, -0.5, 16 * t), P(-1.3 + 2.6 * t, 0.5, 16 * t), '#3a2c20', 1);
  }
  poly(ctx, [P(-1.3, 0.5, 0), P(1.3, 0.5, 16), P(1.3, 0.5, 11), P(-1.3, 0.5, -5)], '#3a2c20');
}

// ------------------------------------------------------------------ stalls

const SW = 1.62;
const SD = 1.1;

function stallBase(ctx: Ctx) {
  const [cx, cy] = P(SW / 2, SD / 2);
  ctx.translate(-cx, -cy);
  const wood = '#4c382b';
  // Back wall and posts.
  poly(ctx, [P(0, 0.06, 74), P(SW, 0.06, 74), P(SW, 0.06, 0), P(0, 0.06, 0)], vertical(ctx, -70, 30, '#221a1a', '#4b3426'));
  onLeft(ctx, 0, 0.07, () => {
    for (let u = 7; u < SW * 32; u += 7.4) rect(ctx, u, 0, 0.9, 74, 'rgba(10,8,8,.4)');
    rect(ctx, 4, 40, SW * 32 - 8, 3, '#7b5a3e');
    const jar = (u: number, c: string, h: number) => { rect(ctx, u, 43, 6, h, c, 1.5); rect(ctx, u + 1, 43 + h, 4, 2, '#d8c39a'); };
    jar(8, '#5f8a7b', 9); jar(17, '#a8704a', 7); jar(26, '#6d7fa0', 10); jar(37, '#a8944c', 8);
  });
  const post = (gx: number, gy: number, h: number) => {
    const [x, y] = P(gx, gy);
    rect(ctx, x - 1.8, y - h, 3.6, h, horizontal(ctx, x - 2, x + 2, '#9a7450', wood));
  };
  post(0.04, 0.06, 80);
  post(SW - 0.04, 0.06, 80);
  // Counter.
  box(ctx, 0.05, 0.62, SW - 0.05, SD, 0, 25, {
    top: '#a67a50', left: vertical(ctx, -10, 45, '#80583a', '#4e3526'), right: '#3f2c20',
  });
  onLeft(ctx, 0.05, SD, () => {
    for (let u = 8.5; u < 48; u += 8.5) rect(ctx, u, 0, 0.9, 25, 'rgba(20,12,8,.45)');
    rect(ctx, 0, 21, SW * 32 - 3, 4, '#b98a5c');
    rect(ctx, 0, 0, SW * 32 - 3, 3, 'rgba(10,8,8,.4)');
  });
  poly(ctx, [P(0.18, 0.7, 25), P(0.5, 0.7, 25), P(0.5, 1.02, 25), P(0.18, 1.02, 25)], '#6a4c34');
  for (const [gx, gy] of [[0.26, 0.8], [0.4, 0.8], [0.33, 0.92]] as Pt[]) ellipse(ctx, ...P(gx, gy, 28), 3.6, 3.4, '#c98a4e');
  const [sx, sy] = P(1.2, 0.86, 25);
  line(ctx, [sx, sy], [sx, sy - 15], '#d8b56a', 1.6);
  line(ctx, [sx - 9, sy - 13], [sx + 9, sy - 15], '#d8b56a', 1.4);
  ellipse(ctx, sx - 9, sy - 6, 4.6, 1.8, '#d8b56a');
  ellipse(ctx, sx + 9, sy - 8, 4.6, 1.8, '#d8b56a');
}

/** Tinted. Light and dark stripes, so the player's colour stays but the cloth still reads as cloth. */
function stallCanopy(ctx: Ctx) {
  const [cx, cy] = P(SW / 2, SD / 2);
  ctx.translate(-cx, -cy);
  const n = 7;
  const x0 = -0.1;
  const x1 = SW + 0.1;
  const back = { gy: -0.06, z: 92 };
  const front = { gy: SD + 0.24, z: 62 };
  poly(ctx, [P(x1, back.gy, back.z), P(x1, front.gy, front.z), P(x1, back.gy, front.z + 2)], '#5b5b66');
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n;
    const b = x0 + ((x1 - x0) * (i + 1)) / n;
    const pale = i % 2 === 0;
    const [, yb] = P(a, back.gy, back.z);
    const [, yf] = P(b, front.gy, front.z);
    poly(ctx, [P(a, back.gy, back.z), P(b, back.gy, back.z), P(b, front.gy, front.z), P(a, front.gy, front.z)],
      pale ? vertical(ctx, yb, yf, '#ffffff', '#e2e2e8') : vertical(ctx, yb, yf, '#a9a9b6', '#8f8f9f'));
    const [lx, ly] = P(a, front.gy, front.z);
    const [rx, ry] = P(b, front.gy, front.z);
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.lineTo(rx, ry);
    ctx.lineTo(rx, ry + 5);
    ctx.quadraticCurveTo((lx + rx) / 2 + 0.5, (ly + ry) / 2 + 14, lx, ly + 5);
    ctx.closePath();
    ctx.fillStyle = pale ? '#d2d2db' : '#767686';
    ctx.fill();
  }
  line(ctx, P(x0, back.gy, back.z), P(x1, back.gy, back.z), '#ffffff', 1.6);
  line(ctx, P(x0, front.gy, front.z), P(x1, front.gy, front.z), 'rgba(255,255,255,.75)', 1.1);
}

/** Tinted. A round sign that carries the player's shape. */
function sign(ctx: Ctx) {
  ellipse(ctx, 0, 0, 14.5, 14.5, '#ffffff');
  ellipse(ctx, 0, 0, 12, 12, '#1a1f2a');
}

// -------------------------------------------------------------- characters

/** Tinted coat and arms. */
function coat(ctx: Ctx) {
  ctx.beginPath();
  ctx.moveTo(-7.5, -31);
  ctx.bezierCurveTo(-12, -27, -13, -10, -13.5, -3);
  ctx.quadraticCurveTo(0, 5.5, 13.5, -3);
  ctx.bezierCurveTo(13, -10, 12, -27, 7.5, -31);
  ctx.quadraticCurveTo(0, -35, -7.5, -31);
  ctx.closePath();
  ctx.fillStyle = horizontal(ctx, -13, 13, '#ffffff', '#dcdce4', '#83838f');
  ctx.fill();
  ctx.strokeStyle = '#3a3a48';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  line(ctx, [0, -30], [0.5, 0], 'rgba(40,40,56,.5)', 1.2);
  for (const [x, a] of [[-12, 0.18], [11.6, -0.18]] as Pt[]) {
    ctx.save();
    ctx.translate(x, -19);
    ctx.rotate(a);
    ellipse(ctx, 0, 0, 4.4, 9.4, x < 0 ? '#f4f4f8' : '#90909c', '#3a3a48', 1.3);
    ctx.restore();
  }
}

function head(ctx: Ctx) {
  ellipse(ctx, 0, -40, 9.6, 9.4, radial(ctx, -4, -44, 16, [0, '#ffdcb6'], [0.6, '#e9ae80'], [1, '#b57a58']), INK, 1.3);
  ellipse(ctx, -4.2, -39, 1.3, 1.8, INK);
  ellipse(ctx, 2, -38.4, 1.3, 1.8, INK);
  ellipse(ctx, -13, -10.5, 3, 3, '#e9ae80', INK, 1);
  ellipse(ctx, 12.6, -10.5, 3, 3, '#b98260', INK, 1);
  rect(ctx, -8.5, -33.5, 17, 5, '#efe3cb', 2.5);
}

/** Six merchant hats, all neutral so the player's colour stays the signal. */
const HATS: ((ctx: Ctx) => void)[] = [
  (ctx) => { // flat cap
    ellipse(ctx, -3, -46, 13, 4, '#38434e', INK, 1.2);
    ctx.beginPath(); ctx.ellipse(0, -47, 10.5, 7, 0, Math.PI, 0); ctx.closePath();
    ctx.fillStyle = '#4e5c69'; ctx.fill(); ctx.stroke();
  },
  (ctx) => { // wide brim
    ellipse(ctx, 0, -46, 17, 5.6, '#7a5c3e', INK, 1.2);
    rect(ctx, -8, -57, 16, 11, '#8f6d4a', 4);
    rect(ctx, -8, -49.5, 16, 3, '#3a2b20');
  },
  (ctx) => { // headscarf
    ctx.beginPath(); ctx.arc(0, -42, 10.6, Math.PI * 0.95, Math.PI * 0.06); ctx.closePath();
    ctx.fillStyle = '#d9d0bb'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
    poly(ctx, [[9, -45], [18, -42], [15, -36], [9, -40]], '#b9af98', INK, 1);
  },
  (ctx) => { // tall hat
    ellipse(ctx, 0, -47, 13, 4.2, '#232c37', INK, 1.2);
    rect(ctx, -8, -65, 16, 18, horizontal(ctx, -8, 8, '#435061', '#1c242d'), 2);
    rect(ctx, -8, -52, 16, 3.4, '#c9b27c');
  },
  (ctx) => { // knitted cap
    ctx.beginPath(); ctx.arc(0, -43, 10.4, Math.PI, 0); ctx.closePath();
    ctx.fillStyle = '#6b7f86'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
    rect(ctx, -11, -46, 22, 5, '#93a6aa', 2.5);
    ellipse(ctx, 0, -55, 3.8, 3.8, '#d9e2e0', INK, 1);
  },
  (ctx) => { // hood
    ctx.beginPath(); ctx.moveTo(-11, -33); ctx.bezierCurveTo(-15, -50, -4, -56, 5, -54);
    ctx.bezierCurveTo(14, -50, 13, -38, 11, -32); ctx.lineTo(7, -33);
    ctx.bezierCurveTo(9, -44, 4, -48, -1, -48); ctx.bezierCurveTo(-8, -47, -9, -40, -7, -33); ctx.closePath();
    ctx.fillStyle = '#59506b'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.stroke();
  },
];

/** The officer's uniform, worn over the player's coat, which still shows at the front. */
function uniform(ctx: Ctx) {
  ctx.beginPath();
  ctx.moveTo(-7.5, -31);
  ctx.bezierCurveTo(-12, -27, -13, -10, -13.5, -3);
  ctx.quadraticCurveTo(-8, 1, -3, 1);
  ctx.lineTo(-1.5, -31);
  ctx.closePath();
  ctx.fillStyle = '#24416b';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(7.5, -31);
  ctx.bezierCurveTo(12, -27, 13, -10, 13.5, -3);
  ctx.quadraticCurveTo(9, 0, 4, 1);
  ctx.lineTo(2.5, -31);
  ctx.closePath();
  ctx.fillStyle = '#152a48';
  ctx.fill();
  rect(ctx, -13, -30, 8, 3.4, '#f2c867', 1.5);
  rect(ctx, 5, -30, 8, 3.4, '#c79a42', 1.5);
  ellipse(ctx, -5.4, -22, 1.4, 1.4, '#f2c867');
  ellipse(ctx, -5.8, -14, 1.4, 1.4, '#f2c867');
  ellipse(ctx, 6, -22, 1.4, 1.4, '#c79a42');
  ellipse(ctx, 6.4, -14, 1.4, 1.4, '#c79a42');
}

function officerHat(ctx: Ctx) {
  ellipse(ctx, -3, -45, 11.5, 3.6, '#0f1d33', INK, 1);
  poly(ctx, [[-10, -46], [-14, -54], [0, -58], [14, -54], [10, -46]], horizontal(ctx, -14, 14, '#33588e', '#16294a'), INK, 1.2);
  rect(ctx, -10, -49, 20, 3.6, '#f2c867');
  ctx.save();
  ctx.translate(-1, -52);
  shapePath(ctx, 'star', 3.6);
  ctx.fillStyle = '#ffe9ad';
  ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------------ crates

const C = 0.46;
const CH = 32;

function crateBody(ctx: Ctx) {
  box(ctx, -C, -C, C, C, 0, CH, { top: '#8f5f35', left: vertical(ctx, -CH, 14, '#d19555', '#a86c39'), right: vertical(ctx, -CH, 14, '#94602f', '#6d4323') });
  const face = (light: boolean) => {
    const w = C * 64;
    const [plank, frame, dark] = light ? ['rgba(70,36,14,.55)', '#e6b374', '#8b5a30'] : ['rgba(40,20,8,.6)', '#a8713f', '#54331b'];
    for (const v of [11, 21]) rect(ctx, 0, v, w, 1.1, plank);
    ctx.save();
    ctx.beginPath(); ctx.rect(5, 5, w - 10, CH - 10); ctx.clip();
    line(ctx, [3, 3], [w - 3, CH - 3], dark, 6.6);
    line(ctx, [3, 3], [w - 3, CH - 3], frame, 4.6);
    ctx.restore();
    ctx.strokeStyle = dark;
    ctx.lineWidth = 5.8;
    ctx.strokeRect(2.9, 2.9, w - 5.8, CH - 5.8);
    ctx.strokeStyle = frame;
    ctx.lineWidth = 4.2;
    ctx.strokeRect(2.4, 2.4, w - 4.8, CH - 4.8);
    for (const [u, v] of [[2.6, 2.6], [w - 2.6, 2.6], [2.6, CH - 2.6], [w - 2.6, CH - 2.6]] as Pt[]) ellipse(ctx, u, v, 0.9, 0.9, dark);
  };
  onLeft(ctx, -C, C, () => face(true));
  onRight(ctx, C, C, () => face(false));
  // The dark inside, seen once the lid is off.
  const i = C - 0.09;
  poly(ctx, [P(-i, -i, CH), P(i, -i, CH), P(i, i, CH), P(-i, i, CH)], '#1b0f0a');
  ctx.clip();
  poly(ctx, [P(-i, -i, CH), P(i, -i, CH), P(i, -i, CH - 12), P(-i, -i, CH - 12)], '#3c2413');
  poly(ctx, [P(-i, -i, CH), P(-i, i, CH), P(-i, i, CH - 12), P(-i, -i, CH - 12)], '#56351d');
}

function crateLid(ctx: Ctx) {
  const o = C + 0.05;
  box(ctx, -o, -o, o, o, 0, 6, { top: '#d9a262', left: '#c08548', right: '#7b4f28', edge: '#f3c98d' });
  for (let i = 1; i < 4; i++) line(ctx, P(-o, -o + (i * o) / 2, 6), P(o, -o + (i * o) / 2, 6), 'rgba(80,42,18,.6)', 1);
  for (const gx of [-o + 0.12, o - 0.24]) {
    poly(ctx, [P(gx, -o, 7), P(gx + 0.13, -o, 7), P(gx + 0.13, o, 7), P(gx, o, 7)], '#eebd7f', '#8b5a30', 0.7);
  }
}

// ------------------------------------------------------------------- goods

/** Dark rim behind every good, so it stays readable over light and dark. */
function rimmed(draw: (ctx: Ctx) => void) {
  return centred(48, (ctx) => {
    ctx.save();
    ctx.shadowColor = INK;
    ctx.shadowBlur = 0;
    const layer = document.createElement('canvas');
    layer.width = layer.height = 48 * 4;
    const inner = layer.getContext('2d')!;
    inner.scale(4, 4);
    inner.translate(24, 24);
    draw(inner);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      ctx.shadowOffsetX = Math.cos(a) * 1.8 * 4;
      ctx.shadowOffsetY = Math.sin(a) * 1.8 * 4;
      ctx.drawImage(layer, -24, -24, 48, 48);
    }
    ctx.restore();
    ctx.drawImage(layer, -24, -24, 48, 48);
  });
}

/** Tea: a square tin with a round lid and a leaf. */
function tea(ctx: Ctx) {
  rect(ctx, -12, -9, 24, 26, horizontal(ctx, -12, 12, '#5fae7d', '#3f8a62', '#245a43'), 3);
  rect(ctx, -9, -15, 18, 7, horizontal(ctx, -9, 9, '#f0dca6', '#b08f4e'), 2);
  rect(ctx, -3, -18, 6, 4, '#f0dca6', 1.5);
  rect(ctx, -9, -5, 18, 18, '#f6eed6', 2);
  ctx.save();
  ctx.translate(0, 4);
  ctx.rotate(-0.7);
  ctx.beginPath();
  ctx.moveTo(-8, 0); ctx.quadraticCurveTo(0, -8, 8, 0); ctx.quadraticCurveTo(0, 8, -8, 0);
  ctx.fillStyle = '#2f8a58';
  ctx.fill();
  line(ctx, [-9, 0], [6, 0], '#d9f0cf', 1.2);
  ctx.restore();
}

/** Cloth: a rolled bolt with a loose end. */
function cloth(ctx: Ctx) {
  poly(ctx, [[-4, 2], [17, -8], [19, 8], [12, 11], [9, 17], [1, 15], [-5, 18]], '#4f79c9');
  poly(ctx, [[-4, 2], [17, -8], [18, -1], [-4, 9]], '#3a5da4');
  ctx.save();
  ctx.rotate(-0.44);
  rect(ctx, -14, -12, 32, 17, vertical(ctx, -12, 5, '#a9c4ff', '#6b93e6', '#3a5da4'), 7);
  rect(ctx, 6, -12, 3, 17, '#f3e6c2');
  rect(ctx, 11, -12, 1.8, 17, '#f3e6c2');
  ellipse(ctx, -11, -3.5, 6.4, 8.5, '#dfe9ff');
  ctx.strokeStyle = '#3a5da4';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(-11, -3.5, 3.8, 5.4, 0, 0.4, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-11, -3.5, 1.4, 2.2, 0, 0, Math.PI * 1.5); ctx.stroke();
  ctx.restore();
}

/** Spice: a heaped cone in a bowl. */
function spice(ctx: Ctx) {
  ctx.beginPath();
  ctx.moveTo(-15, 4); ctx.quadraticCurveTo(-6, -4, -1, -17); ctx.quadraticCurveTo(1, -19, 3, -16);
  ctx.quadraticCurveTo(7, -4, 15, 4); ctx.closePath();
  ctx.fillStyle = horizontal(ctx, -14, 14, '#ffb03a', '#f07f24', '#b4481a');
  ctx.fill();
  for (const [x, y] of [[-5, -1], [1, -7], [5, 0], [-1, 1], [2, -12]] as Pt[]) ellipse(ctx, x, y, 1, 1, '#ffe08a');
  ellipse(ctx, 0, 4, 17, 4.4, '#7b3f8c');
  ellipse(ctx, 0, 3.4, 14.4, 2.9, '#e8791f');
  ctx.beginPath();
  ctx.moveTo(-17, 4); ctx.bezierCurveTo(-15, 18, 15, 18, 17, 4);
  ctx.quadraticCurveTo(0, 12, -17, 4);
  ctx.fillStyle = horizontal(ctx, -17, 17, '#c38bd6', '#8d50a4', '#54296a');
  ctx.fill();
  rect(ctx, -7, 14, 14, 3.4, '#54296a', 1.5);
}

/** Gems: one large cut stone, point down, with glints. */
function gems(ctx: Ctx) {
  const top: Pt[] = [[-11, -13], [11, -13], [18, -4], [0, 18], [-18, -4]];
  poly(ctx, top, '#38c7dd');
  poly(ctx, [[-11, -13], [-18, -4], [-8, -4]], '#a8f3ff');
  poly(ctx, [[-11, -13], [0, -13], [-8, -4]], '#d9fbff');
  poly(ctx, [[0, -13], [-8, -4], [8, -4]], '#79e4f3');
  poly(ctx, [[0, -13], [11, -13], [8, -4]], '#4bcfe4');
  poly(ctx, [[11, -13], [18, -4], [8, -4]], '#2497b5');
  poly(ctx, [[-18, -4], [-8, -4], [0, 18]], '#5fdcee');
  poly(ctx, [[-8, -4], [8, -4], [0, 18]], '#2fb4cf');
  poly(ctx, [[8, -4], [18, -4], [0, 18]], '#17718f');
  line(ctx, [-13, -15], [-13, -21], '#ffffff', 1.4);
  line(ctx, [-16, -18], [-10, -18], '#ffffff', 1.4);
}

/** Relics: a golden two-handled urn with a watching eye. */
function relics(ctx: Ctx) {
  ctx.strokeStyle = '#c4912f';
  ctx.lineWidth = 3;
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(s * 11, -6, 5.4, 7, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-6, -13); ctx.bezierCurveTo(-7, -7, -14, -6, -13, 3); ctx.bezierCurveTo(-12, 11, -6, 13, -5, 15);
  ctx.lineTo(5, 15); ctx.bezierCurveTo(6, 13, 12, 11, 13, 3); ctx.bezierCurveTo(14, -6, 7, -7, 6, -13); ctx.closePath();
  ctx.fillStyle = horizontal(ctx, -13, 13, '#fff0ab', '#eebb45', '#9b6418');
  ctx.fill();
  rect(ctx, -9, -17, 18, 4.6, horizontal(ctx, -9, 9, '#fff0ab', '#b27a22'), 2);
  rect(ctx, -8, 14, 16, 4.4, horizontal(ctx, -8, 8, '#eebb45', '#8a5614'), 1.5);
  ctx.beginPath(); ctx.moveTo(-8, 1); ctx.quadraticCurveTo(0, -7, 8, 1); ctx.quadraticCurveTo(0, 8, -8, 1);
  ctx.fillStyle = '#5b2c12'; ctx.fill();
  ellipse(ctx, 0, 0.6, 2.8, 2.8, '#ff6b4a');
  ellipse(ctx, 0, 0.6, 1.1, 1.1, '#2a0f08');
}

// --------------------------------------------------------- effects and marks

const softDisc = (size: number, ...stops: [number, string][]) => big(size, size, size / 2, size / 2, (ctx) => {
  rect(ctx, -size / 2, -size / 2, size, size, radial(ctx, 0, 0, size / 2, ...stops));
});

function stamp(color: string, mark: (ctx: Ctx) => void) {
  return centred(44, (ctx) => {
    ellipse(ctx, 0, 0, 19, 19, color, INK, 2.4);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    mark(ctx);
    ctx.stroke();
  });
}

const badge = (shape: string) => centred(24, (ctx) => {
  shapePath(ctx, shape, 9);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
});

function coin(ctx: Ctx) {
  ellipse(ctx, 0, 0, 8.6, 8.6, radial(ctx, -3, -3, 13, [0, '#fff3bd'], [0.5, '#ffcf4f'], [1, '#b67a1b']), '#5e3a0c', 1.5);
  ctx.strokeStyle = '#a56c17';
  ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.arc(0, 0, 5.4, 0, Math.PI * 2); ctx.stroke();
  rect(ctx, -1, -3.4, 2, 6.8, '#a56c17', 1);
}

function rays(ctx: Ctx) {
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const w = i % 2 ? 0.07 : 0.13;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a - w) * 120, Math.sin(a - w) * 120);
    ctx.lineTo(Math.cos(a + w) * 120, Math.sin(a + w) * 120);
    ctx.closePath();
    ctx.fillStyle = radial(ctx, 0, 0, 120, [0, 'rgba(255,255,255,.75)'], [0.5, 'rgba(255,255,255,.28)'], [1, 'rgba(255,255,255,0)']);
    ctx.fill();
  }
}

/** Two opposite searchlight wedges, spun for the alarm. */
function beams(ctx: Ctx) {
  for (const a of [0, Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 118, a - 0.34, a + 0.34);
    ctx.closePath();
    ctx.fillStyle = radial(ctx, 0, 0, 118, [0, 'rgba(255,255,255,.95)'], [0.6, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']);
    ctx.fill();
  }
}

const isoRing = (rx: number, width: number, dash: number[]) => small(rx * 2 + 12, rx + 12, rx + 6, rx / 2 + 6, (ctx) => {
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, rx / 2, 0, 0, Math.PI * 2);
  ctx.setLineDash(dash);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = width;
  ctx.stroke();
});

// ---------------------------------------------------------------- the list

export const ART = {
  'ground.plank.a': plankTile(['#36484a', '#394b4c', '#334546', '#384a4a']),
  'ground.plank.b': plankTile(['#33464a', '#374848', '#3b4c4b', '#314345']),
  'ground.plank.c': plankTile(['#3a4a48', '#324447', '#36484a', '#3b4b49']),
  'ground.stone.a': stoneTile('#33454f', '#30424c'),
  'ground.stone.b': stoneTile('#30424c', '#364853'),
  'ground.mark': big(82, 46, 41, 23, (ctx) => {
    const r = 0.58;
    const k = 0.22;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as Pt[]) {
      line(ctx, P(sx * r, sy * r), P(sx * (r - k), sy * r), '#d8b866', 2.6);
      line(ctx, P(sx * r, sy * r), P(sx * r, sy * (r - k)), '#d8b866', 2.6);
    }
  }),
  'quay.left': quay(false),
  'quay.right': quay(true),

  'building.shed.a': shed({ L: 5, D: 2.6, H: 62, roof: 40, wall: ['#355863', '#1c343f'], tiles: ['#2a4654', '#1a303c'], door: 1.8, lit: [true, false, true, true] }),
  'building.shed.b': shed({ L: 4, D: 2.4, H: 78, roof: 34, wall: ['#5a4a48', '#33292c'], tiles: ['#33424f', '#1f2b36'], door: 1.2, lit: [false, true, true] }),
  'building.crane': big(150, 215, 34, 195, crane),
  'ship.cargo': big(430, 340, 190, 220, ship),
  'ship.boat': big(110, 90, 55, 58, boat),

  'prop.lantern': small(40, 74, 14, 68, lantern),
  'prop.barrel': small(34, 42, 17, 33, barrel),
  'prop.sacks': small(62, 42, 31, 30, sacks),
  'prop.rope': small(34, 26, 17, 18, rope),
  'prop.bollard': small(22, 28, 11, 21, bollard),

  'gate.pillar': small(40, 120, 20, 105, pillar),
  'gate.front': big(130, 175, 24, 145, gateFront),
  'gate.booth': small(66, 112, 33, 88, booth),
  'gate.desk': small(66, 66, 33, 42, desk),
  'gate.barrier': big(96, 60, 10, 48, barrier),
  'gate.gangway': big(130, 90, 65, 45, gangway),

  'stall.base': small(100, 134, 50, 106, stallBase),
  'stall.canopy': small(112, 134, 56, 116, stallCanopy),
  'stall.sign': centred(32, sign),

  'char.coat': small(40, 46, 20, 40, coat),
  'char.head': small(40, 56, 20, 52, head),
  'char.hat.0': small(44, 40, 22, 70, HATS[0]!),
  'char.hat.1': small(44, 40, 22, 70, HATS[1]!),
  'char.hat.2': small(44, 40, 22, 70, HATS[2]!),
  'char.hat.3': small(44, 40, 22, 70, HATS[3]!),
  'char.hat.4': small(44, 40, 22, 70, HATS[4]!),
  'char.hat.5': small(44, 40, 22, 70, HATS[5]!),
  'char.uniform': small(40, 46, 20, 40, uniform),
  'char.hat.officer': small(44, 40, 22, 70, officerHat),

  'crate.body': small(68, 72, 34, 50, crateBody),
  'crate.lid': small(74, 50, 37, 27, crateLid),

  'good.tea': rimmed(tea),
  'good.cloth': rimmed(cloth),
  'good.spice': rimmed(spice),
  'good.gems': rimmed(gems),
  'good.relics': rimmed(relics),

  'badge.circle': badge('circle'),
  'badge.square': badge('square'),
  'badge.triangle': badge('triangle'),
  'badge.diamond': badge('diamond'),
  'badge.star': badge('star'),
  'badge.hexagon': badge('hexagon'),

  'mark.honest': stamp('#2f9e68', (c) => { c.moveTo(-8, 1); c.lineTo(-2, 7); c.lineTo(9, -6); }),
  'mark.smuggled': stamp('#d8432f', (c) => { c.moveTo(-7, -7); c.lineTo(7, 7); c.moveTo(7, -7); c.lineTo(-7, 7); }),
  'mark.ready': stamp('#2b6f86', (c) => { c.moveTo(-8, 1); c.lineTo(-2, 7); c.lineTo(9, -6); }),
  'mark.officer': small(32, 24, 16, 12, (ctx) => {
    ctx.translate(1, 51);
    officerHat(ctx);
  }),
  'mark.pick': isoRing(42, 4, [14, 7]),
  'mark.seized': centred(52, (ctx) => {
    ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.strokeStyle = '#ff4a35'; ctx.lineWidth = 4; ctx.stroke();
    line(ctx, [-15, 15], [15, -15], '#ff4a35', 4);
  }),
  'mark.crown': small(34, 28, 17, 24, (ctx) => {
    poly(ctx, [[-13, 0], [-15, -15], [-7, -8], [0, -19], [7, -8], [15, -15], [13, 0]], vertical(ctx, -19, 0, '#fff0a8', '#f0b23c'), '#5e3a0c', 1.6);
    for (const [x, y] of [[-15, -15], [0, -19], [15, -15]] as Pt[]) ellipse(ctx, x, y, 2.2, 2.2, '#fff6cf', '#5e3a0c', 1);
  }),

  'fx.coin': centred(22, coin),
  'fx.glow': softDisc(128, [0, 'rgba(255,255,255,.95)'], [0.18, 'rgba(255,255,255,.5)'], [0.5, 'rgba(255,255,255,.13)'], [1, 'rgba(255,255,255,0)']),
  'fx.pool': softDisc(128, [0, 'rgba(255,255,255,.62)'], [0.35, 'rgba(255,255,255,.36)'], [0.7, 'rgba(255,255,255,.1)'], [1, 'rgba(255,255,255,0)']),
  'fx.shadow': softDisc(64, [0, 'rgba(0,0,0,.62)'], [0.5, 'rgba(0,0,0,.42)'], [1, 'rgba(0,0,0,0)']),
  'fx.rays': big(240, 240, 120, 120, rays),
  'fx.beams': big(240, 240, 120, 120, beams),
  'fx.puff': centred(28, (ctx) => ellipse(ctx, 0, 0, 13, 13, radial(ctx, 0, 0, 13, [0, 'rgba(255,255,255,.8)'], [1, 'rgba(255,255,255,0)']))),
  'fx.spark': centred(24, (ctx) => poly(ctx, [[0, -11], [2, -2], [11, 0], [2, 2], [0, 11], [-2, 2], [-11, 0], [-2, -2]], '#ffffff')),
  'fx.glint': big(46, 8, 23, 4, (ctx) => ellipse(ctx, 0, 0, 22, 1.5, horizontal(ctx, -22, 22, 'rgba(255,255,255,0)', '#ffffff', 'rgba(255,255,255,0)'))),
  'fx.chip': small(8, 5, 4, 2.5, (ctx) => rect(ctx, -3.5, -2, 7, 4, '#ffffff', 1)),
  'fx.white': big(8, 8, 4, 4, (ctx) => rect(ctx, -4, -4, 8, 8, '#ffffff')),

  'sky.water': big(16, 256, 0, 0, (ctx) => rect(ctx, 0, 0, 16, 256, vertical(ctx, 0, 256, '#0a1b28', '#0c2a37', '#0d3542', '#0a2633'))),
  'sky.vignette': big(256, 256, 0, 0, (ctx) => rect(ctx, 0, 0, 256, 256, radial(ctx, 128, 128, 182, [0, 'rgba(3,10,18,0)'], [0.58, 'rgba(3,10,18,0)'], [1, 'rgba(3,10,18,.78)']))),
} satisfies Record<string, ArtDef>;

export type AssetName = keyof typeof ART;
