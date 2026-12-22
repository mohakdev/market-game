/** Builds the port for one layout and cast, and draws each frame. Knows nothing about cues or views. */
import { Container, Sprite, Text } from 'pixi.js';
import type { PlayerId } from '@black-market/shared';
import { Seat } from './actors.ts';
import type { AssetName, SceneAssets } from './assets/index.ts';
import type { SceneState } from './cues.ts';
import { clamp, ease, fitCamera, lerp, toGrid, toWorld } from './iso.ts';
import type { Camera, PickTarget, Vec } from './iso.ts';
import type { Layout } from './layout.ts';

interface Particle { sprite: Sprite; vx: number; vy: number; gravity: number; spin: number; life: number; age: number; size: number }
interface Glow { sprite: Sprite; base: number; phase: number }
interface Burst { speed: number; up?: number; gravity?: number; life?: number; size?: number; tint?: number | number[]; add?: boolean; spread?: number }

const MAX_PARTICLES = 140;
const CONFETTI = [0xff7a59, 0x4cc9f0, 0xffd166, 0xb892ff, 0x6ddf8a, 0xff8fc7];

/** Repeatable scatter, so the port looks the same after every rebuild. */
function scatter(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

export class Port {
  readonly root = new Container();
  readonly seats = new Map<PlayerId, Seat>();
  readonly layout: Layout;
  /** Sorted by depth: everything that stands on the dock. */
  readonly actors = new Container({ sortableChildren: true });
  /** Above the dimming, for whatever has the spotlight. */
  readonly focus = new Container({ sortableChildren: true });
  readonly fx = new Container();
  readonly barrier: Sprite;
  /** 0 to 1: how far the camera has pushed in on `focusAt`. */
  push = 0;
  focusAt: Vec = { x: 0, y: 0 };
  /** Darkness over everything but the focus layer. */
  dim = 0;
  /** Darkness over everything. */
  veil = 0;
  shake = 0;

  private readonly assets: SceneAssets;
  private readonly still: boolean;
  private readonly world = new Container({ isRenderGroup: true });
  private readonly labels = new Container();
  private readonly water: Sprite;
  private readonly vignette: Sprite;
  private readonly dimmer: Sprite;
  private readonly curtain: Sprite;
  private readonly glints: { sprite: Sprite; phase: number; x: number }[] = [];
  private readonly glows: Glow[] = [];
  private readonly floaters: { sprite: Sprite; y: number; phase: number }[] = [];
  private readonly spare: Sprite[] = [];
  private particles: Particle[] = [];
  private notes: { text: Text; at: Vec; age: number }[] = [];
  private camera: Camera = { x: 0, y: 0, zoom: 1 };
  private width = 1;
  private height = 1;
  private pickable = new Set<PlayerId>();
  private confettiClock = 0;

  constructor(assets: SceneAssets, layout: Layout, cast: { id: PlayerId; name: string }[], still: boolean) {
    this.assets = assets;
    this.layout = layout;
    this.still = still;
    this.water = assets.sprite('sky.water');
    this.vignette = assets.sprite('sky.vignette');
    this.dimmer = this.sheet(0x020a13);
    this.curtain = this.sheet(0x050f18);
    this.barrier = assets.sprite('gate.barrier');

    const sea = new Container();
    const ground = new Container();
    const pools = new Container();
    const glows = new Container();
    this.buildSea(sea);
    this.buildDock(ground, sea);
    this.buildScenery(pools, glows);
    cast.forEach(({ id, name }, i) => {
      const seat = new Seat(assets, id, name, i, layout.stalls[i]!, layout.yard[i]!);
      this.seats.set(id, seat);
      this.actors.addChild(seat.stall, seat.person.view, seat.crate.view, seat.crown);
      this.labels.addChild(seat.tag.view, seat.label.view);
      this.pool(pools, seat.stallAt.x + 2, seat.stallAt.y + 28, 2, 0xffa650, 0.5);
    });
    // Before anyone joins, the stalls are up but have no owners.
    if (!cast.length) {
      layout.stalls.forEach((p, i) => {
        const stall = new Container();
        stall.addChild(assets.sprite('stall.base'), assets.sprite('stall.canopy', [0x5d7f8b, 0x8b7a68, 0x4f7a78, 0x77739a][i % 4]));
        stall.position.set(p.x, p.y);
        stall.zIndex = p.y + 10;
        this.actors.addChild(stall);
        this.pool(pools, p.x, p.y + 26, 1.8, 0xffa650, 0.4);
      });
    }
    this.world.addChild(sea, ground, pools, this.actors, glows, this.dimmer, this.focus, this.fx);
    this.root.addChild(this.water, this.world, this.vignette, this.labels, this.curtain);
  }

  // ------------------------------------------------------------- building

  private sheet(tint: number) {
    const s = this.assets.sprite('fx.white', tint);
    s.anchor.set(0.5);
    s.scale.set(1200);
    s.visible = false;
    return s;
  }

  private buildSea(sea: Container) {
    const rand = scatter(77);
    const { gate } = this.layout;
    const glint = (x: number, y: number, tint: number, sx: number, sy: number) => {
      const sprite = this.assets.sprite('fx.glint', tint);
      sprite.position.set(x, y);
      sprite.scale.set(sx, sy);
      sprite.alpha = 0.35;
      sea.addChild(sprite);
      this.glints.push({ sprite, phase: rand() * 6.3, x });
    };
    for (let i = 0; i < 90; i++) {
      glint(-950 + rand() * 2100, -120 + rand() * 900, rand() < 0.25 ? 0x9fd8d6 : 0x3f8a93, 0.6 + rand() * 1.5, 0.8);
    }
    // Moonlight on open water.
    for (let i = 0; i < 9; i++) glint(gate.x + 330 + (rand() - 0.5) * 60, gate.y - 190 + i * 17, 0xd9efe6, 1.1 + i * 0.16, 1.1);
  }

  private buildDock(ground: Container, sea: Container) {
    const { gx1, gy1 } = this.layout.dock;
    const rand = scatter(41);
    const planks: AssetName[] = ['ground.plank.a', 'ground.plank.b', 'ground.plank.c'];
    const stones: AssetName[] = ['ground.stone.a', 'ground.stone.b'];
    for (let gy = gy1 - 46; gy <= gy1; gy++) {
      for (let gx = gx1 - 46; gx <= gx1; gx++) {
        const p = toWorld(gx, gy);
        if (Math.abs(p.x) > 1050 || p.y < -520) continue;
        // A stone border along the water, planks inside.
        const set = gx >= gx1 || gy >= gy1 ? stones : planks;
        const tile = this.assets.sprite(set[Math.floor(rand() * set.length)]!);
        tile.position.set(p.x, p.y);
        const shade = Math.round(lerp(255, 120, clamp((-60 - p.y) / 420)));
        tile.tint = (shade << 16) | (shade << 8) | Math.min(255, shade + 10);
        ground.addChild(tile);
      }
    }
    for (let gx = gx1 - 46; gx <= gx1; gx++) this.wall(sea, 'quay.left', gx - 0.5, gy1 + 0.5);
    for (let gy = gy1; gy >= gy1 - 46; gy--) this.wall(sea, 'quay.right', gx1 + 0.5, gy + 0.5);
    for (const p of this.layout.yard) {
      const mark = this.assets.sprite('ground.mark');
      mark.position.set(p.x, p.y);
      mark.alpha = 0.62;
      ground.addChild(mark);
    }
  }

  private wall(into: Container, name: AssetName, gx: number, gy: number) {
    const p = toWorld(gx, gy);
    if (Math.abs(p.x) > 1080 || p.y < -520) return;
    const s = this.assets.sprite(name);
    s.position.set(p.x, p.y);
    into.addChild(s);
  }

  private put(name: AssetName, x: number, y: number, bias = 0, tint = 0xffffff) {
    const s = this.assets.sprite(name, tint);
    s.position.set(x, y);
    s.zIndex = y + bias;
    this.actors.addChild(s);
    return s;
  }

  private light(into: Container, name: AssetName, x: number, y: number, sx: number, sy: number, tint: number, alpha: number) {
    const s = this.assets.sprite(name, tint);
    s.blendMode = 'add';
    s.position.set(x, y);
    s.scale.set(sx, sy);
    s.alpha = alpha;
    into.addChild(s);
    this.glows.push({ sprite: s, base: alpha, phase: x * 0.13 + y });
    return s;
  }

  private pool(into: Container, x: number, y: number, size: number, tint: number, alpha: number) {
    this.light(into, 'fx.pool', x, y, size, size / 2, tint, alpha);
  }

  private glow(into: Container, x: number, y: number, size: number, tint: number, alpha: number, depth = 0) {
    this.light(into, 'fx.glow', x, y, size, size, tint, alpha).zIndex = depth;
  }

  private lantern(pools: Container, x: number, y: number) {
    this.put('prop.lantern', x, y);
    this.pool(pools, x + 8, y + 3, 1.9, 0xffa650, 0.42);
    // Sorted with the post, so a stall in front hides the glow too.
    this.glow(this.actors, x + 12, y - 50, 0.8, 0xffbd6b, 0.75, y + 0.5);
  }

  private buildScenery(pools: Container, glows: Container) {
    const { stalls, gate, yard, dock, ship, kind } = this.layout;
    const xs = stalls.map((s) => s.x);
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const gateRow = toGrid(gate.x, gate.y).gy;
    const onDock = (x: number, y: number, pad = 0) => {
      const g = toGrid(x, y);
      return g.gx + pad <= dock.gx1 && g.gy + pad <= dock.gy1;
    };

    // Rows of warehouses, fading with distance.
    const rows: [number, number, number][] = [[-122, 0xffffff, 0], [-262, 0x93a7b6, 120], [-396, 0x64798a, 20]];
    for (const [y, tint, shift] of rows) {
      for (let k = -5; k <= 5; k++) {
        const x = (left + right) / 2 + k * 262 + shift - 70;
        if (!onDock(x, y, 3.4) || Math.abs(x) > 980) continue;
        this.put((k + (shift ? 1 : 0)) % 2 ? 'building.shed.b' : 'building.shed.a', x, y + (k % 2) * 8, -20, tint);
        if (y === -122) this.pool(pools, x - 40, y + 58, 2.2, 0xff9b4a, 0.34);
      }
    }
    const crane = toWorld(dock.gx1 - 1.2, gateRow - 5.2);
    this.put('building.crane', crane.x, crane.y);
    this.glow(glows, crane.x + 104, crane.y - 183, 0.32, 0xff5a4a, 0.9);

    // Customs.
    const near = toWorld(0, 1.3);
    this.put('gate.pillar', gate.x - near.x, gate.y - near.y);
    this.put('gate.front', gate.x + near.x, gate.y + near.y);
    this.barrier.position.set(gate.x + near.x + 8, gate.y + near.y - 26);
    this.barrier.zIndex = gate.y + near.y + 1;
    this.actors.addChild(this.barrier);
    this.put('gate.booth', gate.x - 24, gate.y - 58);
    this.put('gate.desk', gate.x - 56, gate.y + 46);
    this.pool(pools, gate.x - 50, gate.y + 14, 3, 0xffc27a, 0.5);
    this.glow(glows, gate.x - 32, gate.y - 90, 0.7, 0xffbf6e, 0.55);
    this.glow(glows, gate.x - 44, gate.y + 22, 0.4, 0xffbf6e, 0.7);

    // The ship crates leave on.
    const plank = toWorld(dock.gx1 + 0.4, gateRow);
    this.put('gate.gangway', plank.x + 8, plank.y + 4, 60);
    const cargo = this.put('ship.cargo', ship.x, ship.y, 20);
    this.floaters.push({ sprite: cargo, y: ship.y, phase: 0 });
    for (const [dx, dy, size] of [[-61, -119, 0.5], [92, -96, 0.7], [-60, 20, 0.5]] as const) {
      this.glow(glows, ship.x + dx, ship.y + dy, size, 0xffc474, 0.5);
    }

    // Lamp posts between stalls and along the front edge, with their reflections.
    if (kind === 'wide') {
      stalls.slice(1).forEach((s, i) => { if (i % 2 === 0) this.lantern(pools, s.x - 58, s.y - 22); });
      this.lantern(pools, left - 74, 20);
    } else {
      this.lantern(pools, left - 48, stalls[stalls.length - 1]!.y - 26);
      this.lantern(pools, right + 62, 30);
    }
    for (let gx = dock.gx1 - 2; gx > dock.gx1 - 34; gx -= 5) {
      const p = toWorld(gx, dock.gy1);
      if (Math.abs(p.x) > 900 || p.y < -200) continue;
      this.light(pools, 'fx.glow', p.x + 6, p.y + 96, 0.42, 1.3, 0xff9d45, 0.3);
      this.lantern(pools, p.x, p.y);
    }

    // Clutter, kept away from where crates and people move.
    const low = Math.max(...yard.map((p) => p.y));
    this.put('prop.barrel', left - 66, 40);
    this.put('prop.barrel', left - 84, 50);
    this.put('prop.sacks', left - 92, -8);
    const front: [AssetName, number, number][] = [
      ['prop.rope', left + 40, low + 62], ['prop.sacks', left + 150, low + 78],
      ['prop.barrel', left + 196, low + 74], ['prop.barrel', left - 40, low + 40],
    ];
    for (const [name, x, y] of front) if (onDock(x, y, 0.6)) this.put(name, x, y);
    for (let gx = dock.gx1 - 4.5; gx > dock.gx1 - 30; gx -= 5) {
      const p = toWorld(gx, dock.gy1 + 0.15);
      this.put('prop.bollard', p.x, p.y);
    }
    const mooring = toWorld(dock.gx1 - 7, dock.gy1 + 2.4);
    const boat = this.put('ship.boat', mooring.x, mooring.y);
    boat.scale.x = -1;
    this.floaters.push({ sprite: boat, y: mooring.y, phase: 2 });
  }

  // -------------------------------------------------------------- effects

  burst(name: AssetName, at: Vec, count: number, o: Burst) {
    if (this.still) return;
    for (let i = 0; i < count && this.particles.length < MAX_PARTICLES; i++) {
      const sprite = this.spare.pop() ?? new Sprite();
      const spread = o.spread ?? 10;
      sprite.texture = this.assets.get(name);
      sprite.anchor.set(0.5);
      sprite.tint = Array.isArray(o.tint) ? o.tint[i % o.tint.length]! : o.tint ?? 0xffffff;
      sprite.blendMode = o.add ? 'add' : 'normal';
      sprite.position.set(at.x + (Math.random() - 0.5) * spread, at.y + (Math.random() - 0.5) * spread * 0.5);
      sprite.alpha = 1;
      this.fx.addChild(sprite);
      const a = Math.random() * Math.PI * 2;
      const v = o.speed * (0.4 + Math.random() * 0.6);
      this.particles.push({
        sprite, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 - (o.up ?? 0) * (0.6 + Math.random() * 0.6),
        gravity: o.gravity ?? 0, spin: (Math.random() - 0.5) * 8, life: (o.life ?? 0.8) * (0.7 + Math.random() * 0.5), age: 0, size: o.size ?? 1,
      });
    }
  }

  /** A short rising note such as "+12". */
  note(message: string, at: Vec, color: number) {
    const text = new Text({
      text: message, resolution: 2,
      style: { fontFamily: 'system-ui, sans-serif', fontSize: 17, fontWeight: '800', fill: color, stroke: { color: 0x07121b, width: 4, join: 'round' } },
    });
    text.anchor.set(0.5);
    this.labels.addChild(text);
    this.notes.push({ text, at, age: 0 });
  }

  clearEffects() {
    for (const p of this.particles) this.retire(p.sprite);
    this.particles = [];
    for (const n of this.notes) n.text.destroy();
    this.notes = [];
  }

  private retire(sprite: Sprite) {
    sprite.removeFromParent();
    this.spare.push(sprite);
  }

  // -------------------------------------------------------------- settling

  /** Puts everything exactly where `state` says, dropping any half-finished motion. */
  settle(state: SceneState) {
    this.push = this.dim = this.shake = this.veil = 0;
    this.barrier.rotation = 0;
    for (const seat of this.seats.values()) {
      this.actors.addChild(seat.person.view, seat.crate.view);
      this.placeOfficer(seat, state.officerId === seat.id);
      this.placeCrate(seat, state);
    }
    this.celebrate(state.winners);
    this.pose(state);
  }

  placeOfficer(seat: Seat, onDuty: boolean) {
    seat.setOnDuty(onDuty);
    seat.person.walking = false;
    seat.person.face(false);
    seat.person.at(onDuty ? this.layout.officer : seat.home);
  }

  placeCrate(seat: Seat, state: SceneState) {
    const look = state.crates[seat.id];
    const { crate } = seat;
    if (look) {
      crate.view.visible = look.place !== 'shipped';
      crate.at(seat.yard);
      if (look.place === 'opened') crate.openLid();
      else crate.closeLid();
      if (look.place === 'shipped') seat.tag.hide();
      else seat.tag.show(look.declared, look.count, look.honest);
      return;
    }
    seat.tag.hide();
    // Same open crate for every merchant while packing: it says nothing about what goes in.
    crate.view.visible = state.phase === 'pack' && seat.id !== state.officerId;
    crate.at(seat.packSpot);
    if (state.ready.includes(seat.id)) crate.closeLid();
    else crate.openLid();
  }

  /** Small poses that follow the state straight away, whatever is still playing. */
  pose(state: SceneState) {
    for (const seat of this.seats.values()) {
      seat.person.busy = state.phase === 'pack' && seat.id !== state.officerId && !state.ready.includes(seat.id);
    }
  }

  celebrate(winners: PlayerId[]) {
    for (const seat of this.seats.values()) {
      const won = winners.includes(seat.id);
      seat.crown.visible = won;
      seat.person.cheering = won;
    }
  }

  setPickable(ids: PlayerId[]) {
    this.pickable = new Set(ids);
  }

  // ------------------------------------------------------------ each frame

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    // Labels keep their size on screen, so leave them room.
    const zoomIn = fitCamera(this.layout.bounds, Math.max(40, width - 12), Math.max(40, height - 40));
    // On a big screen, stand further back and show more of the harbour, with the ship.
    const ease = clamp((zoomIn.zoom - 0.95) / 0.8);
    const idle = this.seats.size ? 0 : 0.12;
    this.camera = {
      x: zoomIn.x + (this.layout.kind === 'wide' ? 34 * ease : 0), y: zoomIn.y, zoom: zoomIn.zoom * (1 - 0.18 * ease - idle),
    };
    this.water.scale.set(width / 16, height / 256);
    this.vignette.scale.set(width / 256, height / 256);
    this.curtain.position.set(width / 2, height / 2);
  }

  private view(): Camera {
    const k = ease.inOut(clamp(this.push));
    const { x, y, zoom } = this.camera;
    const close = Math.max(zoom * 1.35, Math.min(this.width / 220, this.height / 172, 3.6));
    return { x: lerp(x, this.focusAt.x, k), y: lerp(y, this.focusAt.y, k), zoom: lerp(zoom, close, k) };
  }

  private toScreen(x: number, y: number): Vec {
    return { x: x * this.world.scale.x + this.world.x, y: y * this.world.scale.y + this.world.y };
  }

  tick(dt: number, time: number) {
    const cam = this.view();
    const jolt = this.still ? 0 : this.shake;
    this.world.scale.set(cam.zoom);
    this.world.position.set(
      this.width / 2 - cam.x * cam.zoom + (Math.random() - 0.5) * jolt,
      this.height / 2 - cam.y * cam.zoom + (Math.random() - 0.5) * jolt,
    );
    this.dimmer.visible = this.dim > 0.01;
    this.dimmer.alpha = this.dim;
    this.curtain.visible = this.veil > 0.01;
    this.curtain.alpha = this.veil;

    if (!this.still) {
      for (const g of this.glints) {
        g.sprite.alpha = 0.29 + 0.15 * Math.sin(time * 1.1 + g.phase);
        g.sprite.x = g.x + Math.sin(time * 0.35 + g.phase) * 9;
      }
      for (const f of this.floaters) {
        f.sprite.y = f.y + Math.sin(time * 0.9 + f.phase) * 1.8;
        f.sprite.rotation = Math.sin(time * 0.7 + f.phase) * 0.006;
      }
      for (const g of this.glows) {
        g.sprite.alpha = g.base * (0.93 + 0.05 * Math.sin(time * 3.1 + g.phase) + 0.03 * Math.sin(time * 8.7 + g.phase * 2));
      }
    }
    const size = clamp(0.72 + this.camera.zoom * 0.28, 0.86, 1.3);
    const seen = 1 - clamp(this.push * 2);
    const named = this.namesFit(size);
    for (const seat of this.seats.values()) this.tickSeat(seat, time, size, seen, named);
    this.tickEffects(dt);
  }

  /** Names show in full or not at all: a name cut to three letters helps nobody. */
  private namesFit(size: number): boolean {
    const [a, b] = this.layout.stalls;
    const { zoom } = this.camera;
    const step = Math.abs(b!.x - a!.x) * zoom;
    // Alternate stalls stand further back. If that lifts their labels clear, only every other one competes.
    const clear = Math.abs(b!.y - a!.y) * zoom > 27 * size;
    return [...this.seats.values()].every(({ label, onDuty }) =>
      label.fullWidth(onDuty) * size < step * (clear ? (onDuty ? 1.6 : 1.9) : 1) - 4);
  }

  private tickSeat(seat: Seat, time: number, size: number, seen: number, named: boolean) {
    const { person, crate, label, tag, crown, onDuty } = seat;
    person.tick(time, this.still);
    const { badge } = this.layout;
    const top = onDuty ? this.toScreen(badge.x, badge.y) : this.toScreen(seat.stallAt.x + 4, seat.stallAt.y - 104);
    label.set(onDuty, named);
    label.view.scale.set(size);
    const half = (label.width * size) / 2 + 3;
    label.view.position.set(clamp(top.x, half, Math.max(half, this.width - half)), Math.max(13 * size, top.y - 6 * size));
    label.view.alpha = seen;

    const under = this.toScreen(crate.view.x, crate.view.y + 20);
    tag.view.scale.set(size);
    tag.view.position.set(under.x, Math.min(this.height - 12 * size, under.y + 9 * size));
    tag.view.alpha = seen * crate.view.alpha;

    if (crown.visible) {
      crown.position.set(person.view.x, person.view.y - 72 + (this.still ? 0 : Math.sin(time * 3) * 3));
      crown.zIndex = person.view.y + 200;
    }
    crate.ring.visible = this.pickable.has(seat.id) && crate.view.visible;
    if (crate.ring.visible) {
      const beat = this.still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 4.2);
      crate.ring.scale.set(1 + beat * 0.1);
      crate.ring.alpha = 0.7 + beat * 0.3;
    }
  }

  private tickEffects(dt: number) {
    this.particles = this.particles.filter((p) => {
      p.age += dt;
      const t = p.age / p.life;
      if (t >= 1) {
        this.retire(p.sprite);
        return false;
      }
      p.vy += p.gravity * dt;
      p.sprite.x += p.vx * dt;
      p.sprite.y += p.vy * dt;
      p.sprite.rotation += p.spin * dt;
      p.sprite.scale.set(p.size * (1 - 0.4 * t));
      p.sprite.alpha = 1 - t ** 3;
      return true;
    });
    this.notes = this.notes.filter((n) => {
      n.age += dt;
      if (n.age > 1.8) {
        n.text.destroy();
        return false;
      }
      const p = this.toScreen(n.at.x, n.at.y);
      n.text.position.set(p.x, p.y - (this.still ? 14 : ease.out(clamp(n.age / 1.2)) * 26));
      n.text.alpha = clamp((1.8 - n.age) / 0.5) * clamp(n.age / 0.15);
      return true;
    });
    this.confettiClock -= dt;
    if (this.still || this.confettiClock > 0) return;
    this.confettiClock = 0.45;
    for (const { crown, person } of this.seats.values()) {
      if (!crown.visible) continue;
      this.burst('fx.chip', { x: person.view.x, y: person.view.y - 60 }, 9, { speed: 70, up: 120, gravity: 190, life: 1.5, tint: CONFETTI });
    }
  }

  /** Tap areas on screen: each stall, and each crate while it is on show. */
  targets(): PickTarget[] {
    const zoom = this.world.scale.x;
    return [...this.seats.values()].flatMap((seat) => {
      const list: PickTarget[] = [{ id: seat.id, ...this.toScreen(seat.stallAt.x, seat.stallAt.y - 34), w: 90 * zoom, h: 110 * zoom }];
      if (seat.crate.view.visible) {
        list.push({ id: seat.id, ...this.toScreen(seat.crate.view.x, seat.crate.view.y - 14), w: 64 * zoom, h: 60 * zoom });
      }
      return list;
    });
  }

  destroy() {
    this.root.destroy({ children: true });
    for (const s of this.spare) s.destroy();
  }
}
