/** The moving cast: one stall, character, crate and label per player. */
import { Container, Graphics, Sprite, Text } from 'pixi.js';
import type { LegalGood, PlayerId } from '@black-market/shared';
import { playerStyle } from '../contract.ts';
import type { SceneAssets } from './assets/index.ts';
import type { Vec } from './iso.ts';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const PLATE = 0x0a1620;

const mix = (hex: string, toward: number, t: number) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => {
    const a = (n >> shift) & 255;
    return Math.round(a + (((toward >> shift) & 255) - a) * t) << shift;
  };
  return ch(16) | ch(8) | ch(0);
};

export class Person {
  readonly view = new Container();
  private readonly body = new Container();
  private readonly merchantHat: Sprite;
  private readonly officerParts: Sprite[];
  private readonly phase: number;
  walking = false;
  cheering = false;
  busy = false;

  constructor(assets: SceneAssets, index: number) {
    const { color } = playerStyle(index);
    this.phase = index * 1.7;
    const shadow = assets.sprite('fx.shadow');
    shadow.scale.set(0.62, 0.3);
    this.merchantHat = assets.sprite(`char.hat.${(index % 6) as 0 | 1 | 2 | 3 | 4 | 5}`);
    this.officerParts = [assets.sprite('char.uniform'), assets.sprite('char.hat.officer')];
    this.body.addChild(assets.sprite('char.coat', color), this.officerParts[0]!, assets.sprite('char.head'), this.merchantHat, this.officerParts[1]!);
    this.view.addChild(shadow, this.body);
    this.setOfficer(false);
  }

  setOfficer(on: boolean) {
    this.merchantHat.visible = !on;
    for (const p of this.officerParts) p.visible = on;
  }

  at(p: Vec) {
    this.view.position.set(p.x, p.y);
    this.view.zIndex = p.y;
  }

  /** Faces left by default, like the stalls. */
  face(right: boolean) {
    this.body.scale.x = right ? -1 : 1;
  }

  tick(time: number, still: boolean) {
    const t = time + this.phase;
    let y = 0;
    let rotation = 0;
    if (still) {
      // Reduced motion: stand still.
    } else if (this.walking) {
      y = -Math.abs(Math.sin(t * 11)) * 4;
      rotation = Math.sin(t * 11) * 0.07;
    } else if (this.cheering) {
      y = -Math.abs(Math.sin(t * 5)) * 13;
      rotation = Math.sin(t * 5) * 0.09;
    } else if (this.busy) {
      y = -Math.abs(Math.sin(t * 5.2)) * 2.4;
      rotation = Math.sin(t * 2.6) * 0.09;
    } else {
      y = Math.sin(t * 1.9) * 0.7;
      rotation = Math.sin(t * 0.8) * 0.018;
    }
    this.body.position.y = y;
    this.body.rotation = rotation;
  }
}

const LID_Z = -32;

export class CrateActor {
  readonly view = new Container();
  /** Everything that shakes. */
  readonly box = new Container();
  readonly lid: Sprite;
  readonly seam: Sprite;
  readonly ring: Sprite;

  constructor(assets: SceneAssets, index: number) {
    const { color, shape } = playerStyle(index);
    const shadow = assets.sprite('fx.shadow');
    shadow.scale.set(1.35, 0.66);
    shadow.y = 3;
    this.ring = assets.sprite('mark.pick', 0xffe08a);
    this.ring.visible = false;
    this.lid = assets.sprite('crate.lid');
    this.seam = assets.sprite('fx.glow', 0xffc46a);
    this.seam.blendMode = 'add';
    this.seam.y = LID_Z;
    this.seam.scale.set(0.9, 0.42);
    // The owner's shape, stencilled on the side that faces us.
    const plate = assets.sprite('badge.circle', 0x3a2110);
    const badge = assets.sprite(`badge.${shape}`, color);
    for (const [s, size] of [[plate, 1.2], [badge, 0.86]] as const) {
      s.position.set(-15, -8);
      s.scale.set(size, size * 0.95);
      s.skew.y = Math.atan(0.5);
    }
    this.box.addChild(assets.sprite('crate.body'), plate, badge, this.seam, this.lid);
    this.view.addChild(shadow, this.ring, this.box);
    this.closeLid();
    this.view.visible = false;
  }

  at(p: Vec) {
    this.view.position.set(p.x, p.y);
    this.view.zIndex = p.y + 1;
  }

  closeLid() {
    this.reset();
    this.lid.visible = true;
  }

  openLid() {
    this.reset();
    this.lid.visible = false;
  }

  private reset() {
    this.liftLid(0, 0, 0);
    this.lid.alpha = 1;
    this.seam.alpha = 0;
    this.box.position.set(0, 0);
    this.box.rotation = 0;
    this.box.scale.set(1);
    this.view.alpha = 1;
  }

  liftLid(dx: number, dy: number, rotation: number) {
    this.lid.position.set(dx, LID_Z - dy);
    this.lid.rotation = rotation;
  }
}

interface Icon { sprite: Sprite; size: number }

/** A dark pill with small sprites and text. Lives in screen space so it stays sharp and readable. */
class Pill {
  readonly view = new Container();
  /** Width at scale 1. */
  width = 0;
  protected readonly plate = new Graphics();
  protected readonly text: Text;

  constructor(size: number) {
    this.text = new Text({ text: '', style: { fontFamily: FONT, fontSize: size, fontWeight: '700', fill: 0xf2efe4 }, resolution: 2 });
    this.text.anchor.set(0, 0.5);
    this.view.addChild(this.plate, this.text);
    this.view.visible = false;
  }

  /** Lays out `icons` then the text, and draws the plate behind them. */
  protected arrange(icons: Icon[], border: number) {
    const gap = 3;
    const total = icons.reduce((sum, i) => sum + i.size + gap, 0) + (this.text.text ? this.text.width : -gap);
    let x = -total / 2;
    for (const { sprite, size } of icons) {
      sprite.position.set(x + size / 2, 0);
      x += size + gap;
    }
    this.text.position.set(x, 0);
    this.width = total + 12;
    this.plate.clear()
      .roundRect(-this.width / 2, -10, this.width, 20, 10)
      .fill({ color: PLATE, alpha: 0.9 })
      .stroke({ color: border, width: 1.5, alpha: 0.95 });
  }

  protected icon(assets: SceneAssets, name: Parameters<SceneAssets['sprite']>[0], size: number, tint: string | number = 0xffffff): Icon {
    const sprite = assets.sprite(name, tint);
    sprite.scale.set(size / assets.size(name).h);
    sprite.anchor.set(0.5);
    this.view.addChild(sprite);
    return { sprite, size };
  }
}

export class NameLabel extends Pill {
  private readonly name: string;
  private readonly color: number;
  private readonly badge: Icon;
  private readonly cap: Icon;
  private officer = false;
  private named = true;
  private readonly nameWidth: number;

  constructor(assets: SceneAssets, name: string, index: number) {
    super(12);
    const { color, shape } = playerStyle(index);
    this.name = name;
    this.color = parseInt(color.slice(1), 16);
    this.cap = this.icon(assets, 'mark.officer', 20);
    this.badge = this.icon(assets, `badge.${shape}`, 16, color);
    this.view.visible = true;
    this.text.text = name;
    this.nameWidth = this.text.width;
    this.redraw();
  }

  /** Without its name, the officer keeps cap and shape, and a merchant shows nothing: the stall has their shape. */
  set(officer: boolean, named: boolean) {
    this.view.visible = named || officer;
    if (officer === this.officer && named === this.named) return;
    this.officer = officer;
    this.named = named;
    this.redraw();
  }

  /** Full width in px at scale 1, whether or not the name is showing. */
  fullWidth(officer: boolean) {
    return this.nameWidth + 12 + this.badge.size + 3 + (officer ? this.cap.size + 3 : 0);
  }

  private redraw() {
    this.cap.sprite.visible = this.officer;
    this.text.text = this.named ? this.name : '';
    this.arrange(this.officer ? [this.cap, this.badge] : [this.badge], this.color);
  }
}

export class CrateTag extends Pill {
  private readonly assets: SceneAssets;
  private icons: Icon[] = [];
  private key = '';

  constructor(assets: SceneAssets) {
    super(12.5);
    this.assets = assets;
  }

  show(declared: LegalGood, count: number, honest: boolean | null) {
    this.view.visible = true;
    const key = `${declared}${count}${honest}`;
    if (key === this.key) return;
    this.key = key;
    for (const { sprite } of this.icons) sprite.destroy();
    this.icons = [this.icon(this.assets, `good.${declared}`, 20)];
    if (honest !== null) this.icons.unshift(this.icon(this.assets, honest ? 'mark.honest' : 'mark.smuggled', 19));
    // Once opened, the verdict matters more than the count, and there is only room for one.
    this.text.text = honest === null ? `\u00d7${count}` : '';
    this.arrange(this.icons, honest === null ? 0x8a7a58 : honest ? 0x3fbf80 : 0xf0523c);
  }

  hide() {
    this.view.visible = false;
  }
}

export class Seat {
  readonly id: PlayerId;
  readonly index: number;
  readonly stall = new Container();
  readonly person: Person;
  readonly crate: CrateActor;
  readonly label: NameLabel;
  readonly tag: CrateTag;
  readonly crown: Sprite;
  private readonly lamp: Sprite;
  readonly stallAt: Vec;
  readonly yard: Vec;
  readonly home: Vec;
  readonly packSpot: Vec;
  onDuty = false;
  private readonly canopy: Sprite;
  private readonly color: string;

  constructor(assets: SceneAssets, id: PlayerId, name: string, index: number, stallAt: Vec, yard: Vec) {
    const { color, shape } = playerStyle(index);
    this.id = id;
    this.index = index;
    this.color = color;
    this.stallAt = stallAt;
    this.yard = yard;
    this.home = { x: stallAt.x + 27, y: stallAt.y + 27 };
    this.packSpot = { x: stallAt.x - 18, y: stallAt.y + 33 };

    const shadow = assets.sprite('fx.shadow');
    shadow.scale.set(1.9, 0.95);
    shadow.position.set(6, 6);
    this.canopy = assets.sprite('stall.canopy', color);
    const sign = new Container();
    sign.addChild(assets.sprite('stall.sign', color), assets.sprite(`badge.${shape}`, color));
    sign.position.set(-26, -40);
    this.lamp = assets.sprite('fx.glow', 0xffb45e);
    this.lamp.blendMode = 'add';
    // Hangs under the canopy, so it lights the counter and not the cloth.
    this.lamp.position.set(4, -34);
    this.lamp.scale.set(0.85, 0.6);
    this.lamp.alpha = 0.6;
    this.stall.addChild(shadow, assets.sprite('stall.base'), this.lamp, this.canopy, sign);
    this.stall.position.set(stallAt.x, stallAt.y);
    this.stall.zIndex = stallAt.y + 10;

    this.person = new Person(assets, index);
    this.person.at(this.home);
    this.crate = new CrateActor(assets, index);
    this.label = new NameLabel(assets, name, index);
    this.tag = new CrateTag(assets);
    this.crown = assets.sprite('mark.crown');
    this.crown.visible = false;
  }

  /** The officer's own stall is shut and dark for the round. */
  setOnDuty(on: boolean) {
    this.onDuty = on;
    this.person.setOfficer(on);
    this.canopy.tint = on ? mix(this.color, 0x14242f, 0.62) : this.color;
    this.lamp.visible = !on;
  }
}
