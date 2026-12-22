/** The animations. Each cue becomes a Step whose `finish` lands on the same picture as `Port.settle`. */
import { Container } from 'pixi.js';
import type { Sprite } from 'pixi.js';
import type { PlayerId } from '@black-market/shared';
import type { SceneAssets } from './assets/index.ts';
import type { Cue, SceneState } from './cues.ts';
import type { Seat } from './actors.ts';
import { along, clamp, ease, isoPath, lerp, pathLength, span } from './iso.ts';
import type { Vec } from './iso.ts';
import type { Port } from './port.ts';
import type { Step } from './queue.ts';
import type { Sounds } from './sound.ts';

export interface Stage {
  readonly port: Port;
  assets: SceneAssets;
  sounds: Sounds;
  /** Reduced motion. */
  calm: boolean;
  /** The settled picture for the newest view. */
  target(): SceneState;
  revealed(id: PlayerId): void;
}

const STAGGER = 0.16;
const RIDE = 1.25;
const POP = 1.75;
const OPEN = 3.15;
const CALM_OPEN = 2;
const CALM_STEP = 0.4;

/** Seconds a cue will take, used to decide when to hurry. */
export function cueSeconds(cue: Cue, calm: boolean): number {
  switch (cue.kind) {
    case 'phase': return 0.05;
    case 'deal': return 0;
    case 'open': return calm ? CALM_OPEN : OPEN;
    case 'round': return calm ? CALM_STEP : 1.7;
    case 'seal': return calm ? CALM_STEP : RIDE + (cue.ids.length - 1) * STAGGER;
    case 'coins': return calm ? CALM_STEP : 1.3;
    case 'depart': return calm ? CALM_STEP : 1.7 + (cue.ids.length - 1) * 0.3;
    case 'finish': return 0.3;
  }
}

type Moves = Pick<Step, 'update' | 'finish'>;

export function makeStep(stage: Stage, cue: Cue): Step {
  const step = build(stage, cue);
  const duration = cueSeconds(cue, stage.calm);
  if (!stage.calm || cue.kind === 'open' || cue.kind === 'phase' || cue.kind === 'finish') return { ...step, duration };
  // Reduced motion: a short dip of the light, with the change made in the middle of it.
  let done = false;
  const land = () => {
    if (!done) step.finish();
    done = true;
  };
  return {
    duration,
    update(t) {
      stage.port.veil = Math.sin((t / duration) * Math.PI) * 0.45;
      if (t > duration / 2) land();
    },
    finish() {
      stage.port.veil = 0;
      land();
    },
  };
}

/** Runs `run` the first time `t` passes `at`. */
const once = (at: number, run: () => void) => {
  let done = false;
  return (t: number) => {
    if (done || t < at) return;
    done = true;
    run();
  };
};

function build(stage: Stage, cue: Cue): Moves {
  switch (cue.kind) {
    case 'phase': return phase(stage, cue.phase);
    case 'round': return round(stage, cue.officerId);
    case 'seal': return seal(stage, cue.ids);
    case 'open': return open(stage, cue);
    case 'depart': return depart(stage, cue.ids);
    case 'coins': return coins(stage, cue.transfers);
    case 'finish': return finish(stage, cue.winners);
    case 'deal': return { update() {}, finish() {} };
  }
}

const seatsOf = (stage: Stage, ids: PlayerId[]) => ids.flatMap((id) => stage.port.seats.get(id) ?? []);

function phase({ port, sounds, target }: Stage, name: SceneState['phase']): Moves {
  return {
    update() {},
    finish() {
      sounds.play('bell');
      const state = target();
      if (name === 'pack' && state.phase === 'pack') for (const seat of port.seats.values()) port.placeCrate(seat, state);
    },
  };
}

function round(stage: Stage, officerId: PlayerId): Moves {
  const { port, sounds, target } = stage;
  const walks = [...port.seats.values()].map((seat) => {
    const { x, y } = seat.person.view;
    const to = seat.id === officerId ? port.layout.officer : seat.home;
    return { seat, path: isoPath({ x, y }, to), moving: Math.hypot(x - to.x, y - to.y) > 2 };
  });
  const start = once(0, () => {
    sounds.play('steps');
    for (const { seat } of walks) {
      seat.crate.view.visible = false;
      seat.tag.hide();
    }
  });
  const swap = once(0.12, () => walks.forEach(({ seat }) => seat.setOnDuty(seat.id === officerId)));
  return {
    update(t) {
      start(t);
      swap(t);
      for (const { seat, path, moving } of walks) {
        if (!moving) continue;
        const k = ease.inOut(span(t, 0.1, 1.6));
        const p = along(path, k);
        seat.person.face(along(path, k + 0.03).x > p.x + 0.1);
        seat.person.walking = k < 1;
        seat.person.at(p);
      }
    },
    finish() {
      for (const { seat } of walks) {
        port.placeOfficer(seat, seat.id === officerId);
        port.placeCrate(seat, { ...target(), officerId, crates: {}, phase: 'market' });
      }
    },
  };
}

function seal(stage: Stage, ids: PlayerId[]): Moves {
  const { port, sounds, target } = stage;
  const showTag = (seat: Seat) => {
    const look = target().crates[seat.id];
    // An opening further down the queue must not be given away by the tag.
    if (look) seat.tag.show(look.declared, look.count, null);
  };
  // Anyone who packed nothing puts their empty crate away.
  const tidy = () => {
    for (const seat of port.seats.values()) if (!ids.includes(seat.id)) seat.crate.view.visible = false;
  };
  const rides = seatsOf(stage, ids).map((seat, i) => ({
    seat,
    wait: i * STAGGER,
    path: isoPath(seat.packSpot, seat.yard),
    start: once(i * STAGGER, () => {
      seat.crate.closeLid();
      if (i % 2 === 0) sounds.play('slide');
    }),
    land: once(i * STAGGER + 1.05, () => {
      port.burst('fx.puff', { x: seat.yard.x, y: seat.yard.y + 8 }, 5, { speed: 46, life: 0.5, tint: 0x9fb4b0, spread: 40 });
      showTag(seat);
    }),
  }));
  return {
    update(t) {
      tidy();
      for (const { seat, wait, path, start, land } of rides) {
        start(t);
        land(t);
        const { crate } = seat;
        const local = t - wait;
        crate.view.visible = true;
        if (local < 0) continue;
        crate.liftLid(0, (1 - ease.out(span(local, 0, 0.2))) * 16, 0);
        crate.at(along(path, ease.inOut(span(local, 0.18, 1.08))));
        const squash = Math.sin(span(local, 1.05, RIDE) * Math.PI);
        crate.box.scale.set(1 + squash * 0.06, 1 - squash * 0.09);
      }
    },
    finish() {
      tidy();
      for (const { seat } of rides) {
        seat.crate.closeLid();
        seat.crate.view.visible = true;
        seat.crate.at(seat.yard);
        showTag(seat);
      }
    },
  };
}

/** Three bursts of rattling: start, end, strength. */
const RATTLES = [[0.5, 0.74, 0.5], [0.86, 1.08, 0.75], [1.18, 1.4, 1.15]] as const;

/** The centrepiece: push in, rattle, hold, pop. */
function open(stage: Stage, cue: Extract<Cue, { kind: 'open' }>): Moves {
  const { port, assets, sounds, calm } = stage;
  const seat = port.seats.get(cue.id);
  const reveal = once(0, () => stage.revealed(cue.id));
  if (!seat) return { update() {}, finish: () => reveal(0) };

  const { crate } = seat;
  const officer = [...port.seats.values()].find((s) => s.onDuty);
  const popAt = calm ? 0.55 : POP;
  const duration = cueSeconds(cue, calm);
  const at = seat.yard;
  const officerFrom: Vec = officer ? { x: officer.person.view.x, y: officer.person.view.y } : at;
  const officerAt: Vec = { x: at.x + 50, y: at.y + 8 };

  const back = new Container();
  const front = new Container();
  const halo = assets.sprite(cue.honest ? 'fx.rays' : 'fx.beams', cue.honest ? 0xffc866 : 0xff3a26);
  const glow = assets.sprite('fx.glow', cue.honest ? 0xffc866 : 0xff4a30);
  for (const s of [glow, halo]) {
    s.blendMode = 'add';
    s.position.set(at.x, at.y - 40);
    s.alpha = 0;
  }
  back.zIndex = -1;
  front.zIndex = 1e6;
  back.addChild(glow, halo);

  const goods = cue.items.map((good, i) => {
    const holder = new Container();
    const seized = good !== cue.declared;
    holder.addChild(assets.sprite(`good.${good}`));
    let ring: Sprite | null = null;
    if (seized) {
      ring = assets.sprite('mark.seized');
      ring.alpha = 0;
      holder.addChild(ring);
    }
    holder.visible = false;
    front.addChild(holder);
    const u = i - (cue.items.length - 1) / 2;
    return { holder, ring, seized, i, to: { x: at.x + u * 33, y: at.y - 80 + u * u * 3.2 } };
  });
  const stamp = assets.sprite(cue.honest ? 'mark.honest' : 'mark.smuggled');
  stamp.position.set(at.x + 15, at.y - 2);
  stamp.visible = false;
  front.addChild(stamp);

  const begin = once(0, () => {
    port.focusAt = { x: at.x + 6, y: at.y - 44 };
    port.focus.addChild(back, crate.view, front);
    if (officer) {
      port.focus.addChild(officer.person.view);
      officer.person.walking = !calm;
      if (calm) officer.person.at(officerAt);
    }
    seat.tag.hide();
    crate.closeLid();
    crate.view.visible = true;
    crate.at(at);
    if (!calm) sounds.play('steps');
  });
  const cues = calm ? [] : [
    ...RATTLES.map(([from]) => once(from, () => sounds.play('rattle'))),
    once(1.42, () => sounds.play('creak')),
  ];
  const pop = once(popAt, () => {
    reveal(0);
    sounds.play('pop');
    sounds.play(cue.honest ? 'honest' : 'alarm');
    const mouth = { x: at.x, y: at.y - 36 };
    port.burst('fx.puff', mouth, 9, { speed: 95, up: 40, life: 0.6, size: 1.2, tint: cue.honest ? 0xffdf9c : 0xffa08c, spread: 34 });
    port.burst('fx.spark', mouth, 12, { speed: 130, up: 90, gravity: 230, life: 0.8, size: 0.7, add: true, tint: cue.honest ? 0xffe3a0 : 0xff7a5c });
    port.burst('fx.chip', mouth, 7, { speed: 110, up: 120, gravity: 420, life: 0.8, tint: 0xc58a50 });
  });

  /** Before the lid comes off. Must look the same whatever is inside. */
  const suspense = (t: number) => {
    const wild = RATTLES.reduce((sum, [a, b, power]) => sum + (t > a && t < b ? Math.sin(span(t, a, b) * Math.PI) * power : 0), 0);
    const hold = span(t, 1.4, popAt);
    crate.box.rotation = Math.sin(t * 62) * 0.05 * wild;
    crate.box.position.set(Math.sin(t * 71) * 1.6 * wild, -Math.abs(Math.sin(t * 37)) * 3.4 * wild);
    crate.box.scale.set(1 + 0.035 * hold, 1 - 0.055 * hold);
    crate.liftLid(Math.sin(t * 55) * 1.4 * wild, Math.abs(Math.sin(t * 48)) * 4.2 * wild + hold * 2.6, Math.sin(t * 44) * 0.055 * wild);
    crate.seam.alpha = clamp(0.28 * span(t, 0.45, 1.3) + 0.4 * wild + 0.3 * hold);
  };

  const aftermath = (after: number, leaving: number) => {
    const bounce = calm ? 0 : Math.sin(span(after, 0, 0.35) * Math.PI);
    crate.box.rotation = 0;
    crate.box.position.set(0, 0);
    crate.box.scale.set(1 - bounce * 0.07, 1 + bounce * 0.12);
    if (calm) {
      crate.lid.alpha = 1 - span(after, 0, 0.25);
    } else {
      const fly = span(after, 0, 0.75);
      crate.liftLid(-74 * fly, 96 * Math.sin(fly * Math.PI * 0.82), -3.6 * fly);
      crate.lid.alpha = 1 - span(fly, 0.66, 1);
    }
    const show = span(after, 0, 0.18) * (1 - leaving);
    crate.seam.alpha = show * 0.8;
    glow.scale.set(2.2);
    glow.alpha = show * (cue.honest ? 0.8 : 0.55 + (calm ? 0 : 0.25 * Math.sin(after * 16)));
    halo.alpha = show * (cue.honest ? 0.62 : 0.75);
    halo.rotation = calm ? 0.3 : after * (cue.honest ? 0.35 : 5.2);
    port.shake = calm ? 0 : (1 - span(after, 0, 0.32)) * (cue.honest ? 5 : 11);

    for (const { holder, ring, seized, i, to } of goods) {
      const k = calm ? 1 : ease.back(span(after, 0.03 + i * 0.045, 0.42 + i * 0.045));
      // Seized goods go to the officer; the rest drop back into the crate.
      const carried = seized && !calm ? ease.in(span(after, 0.82, 1.2)) : 0;
      const sunk = !seized && !calm ? ease.inOut(span(after, 0.95, 1.25)) : 0;
      holder.visible = true;
      holder.position.set(
        lerp(lerp(at.x, to.x, k), officerAt.x + 6, carried) + (at.x - to.x) * sunk * 0.6,
        lerp(at.y - 26, to.y, k) - carried * 34 + sunk * 46 + (calm ? 0 : Math.sin(after * 6 + i) * 1.2),
      );
      holder.scale.set(Math.max(0.2, k) * (1 - carried * 0.55 - sunk * 0.5));
      holder.alpha = (calm ? span(after, 0, 0.25) * (1 - leaving) : 1) * (1 - span(carried, 0.75, 1)) * (1 - span(sunk, 0.6, 1));
      if (ring) {
        const r = span(after, 0.4, 0.56);
        ring.alpha = r;
        ring.scale.set(calm ? 0.86 : lerp(1.7, 0.86, ease.out(r)));
      }
    }
    const s = span(after, 0.45, 0.62);
    stamp.visible = s > 0;
    stamp.alpha = clamp(s * 2) * (1 - leaving);
    stamp.scale.set(calm ? 0.8 : lerp(1.9, 0.8, ease.out(s)));
  };

  return {
    update(t) {
      begin(t);
      cues.forEach((c) => c(t));
      pop(t);
      const leaving = span(t, duration - 0.4, duration);
      const after = t - popAt;
      port.dim = 0.74 * span(t, 0, 0.4) * (1 - leaving) + (after < 0 ? 0.1 * span(t, 1.36, 1.6) : 0);
      if (!calm) {
        // In quickly, a touch closer while it holds its breath, then a kick back on the pop.
        const creep = 0.86 * ease.out(span(t, 0, 0.6)) + 0.14 * span(t, 0.6, popAt);
        port.push = (creep - 0.09 * Math.sin(span(after, 0, 0.3) * Math.PI)) * (1 - ease.inOut(leaving));
      }
      if (officer && !calm) {
        const k = ease.inOut(span(t, 0, 0.5));
        const home = ease.inOut(leaving);
        officer.person.walking = k < 1 || leaving > 0;
        officer.person.face(leaving > 0);
        officer.person.at({
          x: lerp(lerp(officerFrom.x, officerAt.x, k), port.layout.officer.x, home),
          y: lerp(lerp(officerFrom.y, officerAt.y, k), port.layout.officer.y, home),
        });
      }
      if (after >= 0) aftermath(after, leaving);
      else if (!calm) suspense(t);
    },
    finish() {
      begin(0);
      reveal(0);
      port.actors.addChild(crate.view);
      if (officer) {
        port.actors.addChild(officer.person.view);
        port.placeOfficer(officer, true);
      }
      back.destroy({ children: true });
      front.destroy({ children: true });
      port.push = port.dim = port.shake = 0;
      crate.openLid();
      crate.at(at);
      seat.tag.show(cue.declared, cue.items.length, cue.honest);
    },
  };
}

/** Unopened crates leave shut. Nothing here depends on what is inside. */
function depart(stage: Stage, ids: PlayerId[]): Moves {
  const { port, sounds } = stage;
  const { gate, hold } = port.layout;
  const total = cueSeconds({ kind: 'depart', ids }, false);
  const toGate = (s: Seat) => Math.hypot(s.yard.x - gate.x, s.yard.y - gate.y);
  const trips = seatsOf(stage, ids).sort((a, b) => toGate(a) - toGate(b)).map((seat, i) => ({
    seat,
    wait: i * 0.3,
    path: [seat.yard, { x: gate.x - 40, y: gate.y - 6 }, gate, { x: hold.x, y: hold.y - 10 }, hold],
    start: once(i * 0.3, () => {
      seat.tag.hide();
      sounds.play('slide');
    }),
  }));
  const longest = Math.max(1, ...trips.map(({ path }) => pathLength(path)));
  const begin = once(0, () => sounds.play('gate'));
  return {
    update(t) {
      begin(t);
      port.barrier.rotation = -1.05 * ease.inOut(span(t, 0, 0.3)) * (1 - ease.inOut(span(t, total - 0.25, total)));
      for (const { seat, wait, path, start } of trips) {
        start(t);
        const travel = 0.9 + 0.7 * (pathLength(path) / longest);
        const k = ease.inOut(span(t - wait, 0.05, 0.05 + travel));
        const p = along(path, k);
        seat.crate.at(p);
        // Past the gate it is on the gangway, in front of the ship.
        if (p.x > gate.x + 4) seat.crate.view.zIndex = 1e5;
        seat.crate.view.alpha = 1 - span(k, 0.93, 1);
      }
    },
    finish() {
      port.barrier.rotation = 0;
      for (const { seat } of trips) {
        seat.crate.view.visible = false;
        seat.crate.view.alpha = 1;
        seat.crate.at(seat.yard);
        seat.tag.hide();
      }
    },
  };
}

function coins(stage: Stage, transfers: Extract<Cue, { kind: 'coins' }>['transfers']): Moves {
  const { port, assets, sounds } = stage;
  const totals = new Map<PlayerId, number>();
  const flights = transfers.flatMap(({ from, to, amount }, k) => {
    const a = port.seats.get(from);
    const b = port.seats.get(to);
    if (!a || !b) return [];
    totals.set(from, (totals.get(from) ?? 0) - amount);
    totals.set(to, (totals.get(to) ?? 0) + amount);
    const start = { x: a.person.view.x, y: a.person.view.y - 34 };
    const end = { x: b.person.view.x, y: b.person.view.y - 34 };
    return Array.from({ length: Math.min(8, amount) }, (_, i) => ({ start, end, delay: k * 0.12 + i * 0.055, sprite: assets.sprite('fx.coin') }));
  });
  const begin = once(0, () => {
    sounds.play('coins');
    for (const { sprite } of flights) {
      sprite.visible = false;
      port.fx.addChild(sprite);
    }
  });
  const count = once(0.55, () => {
    for (const [id, amount] of totals) {
      const view = port.seats.get(id)?.person.view;
      if (view && amount !== 0) {
        port.note(amount > 0 ? `+${amount}` : `\u2212${-amount}`, { x: view.x, y: view.y - 52 }, amount > 0 ? 0x8bf0ae : 0xff9a86);
      }
    }
  });
  return {
    update(t) {
      begin(t);
      count(t);
      for (const { start, end, delay, sprite } of flights) {
        const k = span(t, delay, delay + 0.62);
        const p = ease.inOut(k);
        const height = 50 + Math.hypot(end.x - start.x, end.y - start.y) * 0.14;
        sprite.visible = k > 0 && k < 1;
        sprite.position.set(lerp(start.x, end.x, p), lerp(start.y, end.y, p) - Math.sin(p * Math.PI) * height);
        sprite.scale.x = Math.cos(t * 13 + delay * 40);
      }
    },
    finish() {
      begin(0);
      count(1);
      for (const { sprite } of flights) sprite.destroy();
    },
  };
}

function finish({ port, sounds }: Stage, winners: PlayerId[]): Moves {
  return {
    update() {},
    finish() {
      sounds.play('fanfare');
      port.celebrate(winners);
    },
  };
}

/** A small public hint that two players have an arrangement. Plays alongside everything else. */
export function dealSpark(stage: Stage, players: [PlayerId, PlayerId]): Step {
  const { port, assets, sounds, calm } = stage;
  const [a, b] = seatsOf(stage, players);
  if (!a || !b) return { duration: 0, update() {}, finish() {} };
  const from = { x: a.person.view.x, y: a.person.view.y - 46 };
  const to = { x: b.person.view.x, y: b.person.view.y - 46 };
  const add = (name: 'fx.glow' | 'fx.spark', tint: number, x: number, y: number) => {
    const s = assets.sprite(name, tint);
    s.blendMode = 'add';
    s.alpha = 0;
    s.position.set(x, y);
    port.fx.addChild(s);
    return s;
  };
  const dots = Array.from({ length: 17 }, (_, i) => {
    const k = i / 16;
    const s = add('fx.glow', 0xbdf5e6, lerp(from.x, to.x, k), lerp(from.y, to.y, k) - Math.sin(k * Math.PI) * 42);
    s.scale.set(0.17);
    return s;
  });
  const ends = [from, to].map((p) => add('fx.spark', 0xd8fff2, p.x, p.y - 8));
  sounds.play('spark');
  return {
    duration: 1.8,
    update(t) {
      const fade = 1 - span(t, 1.2, 1.8);
      dots.forEach((s, i) => { s.alpha = (calm ? span(t, 0, 0.3) : span(t, i * 0.03, i * 0.03 + 0.15)) * fade; });
      ends.forEach((s, i) => {
        const k = calm ? 1 : span(t, i * 0.45, i * 0.45 + 0.3);
        s.alpha = k * fade;
        s.scale.set(calm ? 0.8 : 0.4 + Math.sin(k * Math.PI) + k * 0.4);
        s.rotation = calm ? 0 : t;
      });
    },
    finish() {
      for (const s of [...dots, ...ends]) if (!s.destroyed) s.destroy();
    },
  };
}
