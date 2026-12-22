/** The isometric port. See ASSETS.md for swapping in final art. */
// The production page forbids eval, which Pixi uses unless this is loaded first.
import 'pixi.js/unsafe-eval';
import { Application } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import type { GameView, PlayerId } from '@black-market/shared';
import type { CreateScene, PortScene, SceneOptions } from '../contract.ts';
import { loadAssets } from './assets/index.ts';
import { diffViews, settledState } from './cues.ts';
import type { Cue, SceneState } from './cues.ts';
import { pick } from './iso.ts';
import { chooseLayout } from './layout.ts';
import { Port } from './port.ts';
import { CueQueue } from './queue.ts';
import type { Step } from './queue.ts';
import { createSounds } from './sound.ts';
import { cueSeconds, dealSpark, makeStep } from './steps.ts';
import type { Stage } from './steps.ts';

/** With this many seconds waiting when a new round starts, skip to the end instead of hurrying. */
const LATE = 3;

/** Rejects if WebGL is unavailable, so the UI can carry on without a scene. */
export const createScene: CreateScene = async (host, options) => {
  const app = new Application();
  await app.init({
    preference: ['webgl'], width: Math.max(1, host.clientWidth), height: Math.max(1, host.clientHeight),
    resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true, antialias: false,
    background: 0x0a1b28, autoStart: false, sharedTicker: false,
  });
  try {
    return new Scene(host, options, app, await loadAssets());
  } catch (error) {
    app.destroy({ removeView: true });
    throw error;
  }
};

class Scene implements PortScene {
  private readonly host: HTMLElement;
  private readonly options: SceneOptions;
  private readonly app: Application;
  private readonly sounds = createSounds();
  private readonly stage: Stage;
  private readonly queue: CueQueue<Cue>;
  private readonly observer: ResizeObserver;
  private port: Port;
  private view: GameView | null = null;
  private state: SceneState | null = null;
  private pickable: PlayerId[] = [];
  /** Deal sparks play beside the queue, so they never hold up a crate. */
  private sparks: { step: Step; age: number }[] = [];
  private time = 0;
  private size: { w: number; h: number };
  private dead = false;

  constructor(host: HTMLElement, options: SceneOptions, app: Application, assets: Stage['assets']) {
    this.host = host;
    this.options = options;
    this.app = app;
    this.size = { w: Math.max(1, host.clientWidth), h: Math.max(1, host.clientHeight) };

    const { canvas } = app;
    // Pixi would claim touches and stop the page scrolling. We only need taps, so listen for clicks ourselves.
    app.renderer.events.setTargetElement(null as unknown as HTMLElement);
    canvas.style.cssText += ';display:block;position:absolute;inset:0;touch-action:pan-y pinch-zoom;';
    canvas.setAttribute('aria-hidden', 'true');
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.appendChild(canvas);

    const scene = this;
    this.stage = {
      get port() { return scene.port; },
      assets, sounds: this.sounds, calm: options.reducedMotion,
      target: () => this.state!,
      revealed: (id) => this.tell(() => options.onCrateRevealed?.(id)),
    };
    this.port = this.build();
    this.queue = new CueQueue(
      (cue) => makeStep(this.stage, cue),
      (cue) => cueSeconds(cue, options.reducedMotion),
      () => { if (this.state) this.port.settle(this.state); },
    );
    app.ticker.maxFPS = 60;
    app.ticker.add(this.frame);
    canvas.addEventListener('click', this.onClick);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('webglcontextrestored', this.resize);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    this.resize();
    this.onVisibility();
  }

  // ------------------------------------------------------------ PortScene

  update(view: GameView | null) {
    if (this.dead || view === this.view) return;
    if (!view) {
      this.skip();
      this.view = this.state = null;
      this.rebuild();
      return;
    }
    const change = diffViews(this.view, view);
    // Finish what the old picture was playing first, so nobody waits for a reveal that never comes.
    const late = !change.snap && change.cues.some((c) => c.kind === 'round') && this.queue.backlog > LATE;
    if (change.snap || late) this.skip();
    this.view = view;
    this.state = settledState(view);
    if (change.snap) {
      if (change.rebuild) this.rebuild();
      else this.port.settle(this.state);
      return;
    }
    for (const cue of change.cues) {
      if (cue.kind === 'deal') this.spark(cue.players);
      else this.queue.push([cue]);
    }
    if (document.hidden) this.skip();
    if (this.queue.idle) this.port.settle(this.state);
    else this.port.pose(this.state);
  }

  setPickable(ids: PlayerId[]) {
    if (this.dead) return;
    this.pickable = [...ids];
    this.port.setPickable(this.pickable);
  }

  setMuted(muted: boolean) {
    this.sounds.setMuted(muted);
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    this.observer.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    const { canvas } = this.app;
    canvas.removeEventListener('click', this.onClick);
    canvas.removeEventListener('pointermove', this.onMove);
    canvas.removeEventListener('webglcontextrestored', this.resize);
    this.app.ticker.remove(this.frame);
    this.sounds.destroy();
    this.port.destroy();
    this.app.destroy({ removeView: true }, { children: true });
    this.stage.assets.destroy();
  }

  // -------------------------------------------------------------- internals

  private tell(run: () => void) {
    try { run(); } catch (error) { console.error(error); }
  }

  private build() {
    const cast = (this.view?.players ?? []).map(({ id, name }) => ({ id, name }));
    const layout = chooseLayout(cast.length || 4, this.size.w, this.size.h);
    const port = new Port(this.stage.assets, layout, cast, this.options.reducedMotion);
    this.app.stage.addChild(port.root);
    port.resize(this.size.w, this.size.h);
    port.setPickable(this.pickable);
    return port;
  }

  private rebuild() {
    this.port.destroy();
    this.port = this.build();
    if (this.state) this.port.settle(this.state);
  }

  /** Completes every running animation and lands on the current state. */
  private skip() {
    this.guard(() => this.queue.flush());
    for (const { step } of this.sparks) step.finish();
    this.sparks = [];
    this.port.clearEffects();
    if (this.state) this.port.settle(this.state);
  }

  private spark(players: [PlayerId, PlayerId]) {
    if (!document.hidden) this.sparks.push({ step: dealSpark(this.stage, players), age: 0 });
  }

  /** A broken animation must never freeze the game: report it and jump to the settled picture. */
  private guard(run: () => void) {
    try {
      run();
    } catch (error) {
      console.error('Scene animation failed', error);
      if (this.state) this.port.settle(this.state);
    }
  }

  private frame = (ticker: Ticker) => {
    const dt = Math.min(ticker.elapsedMS / 1000, 0.25);
    this.time += dt;
    this.guard(() => this.queue.tick(dt));
    this.sparks = this.sparks.filter((s) => {
      s.age += dt;
      if (s.age < s.step.duration) {
        s.step.update(s.age);
        return true;
      }
      s.step.finish();
      return false;
    });
    this.port.tick(dt, this.time);
  };

  private resize = () => {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (this.dead || w < 1 || h < 1) return;
    this.size = { w, h };
    this.app.renderer.resize(w, h);
    if (chooseLayout(this.port.layout.stalls.length, w, h).kind === this.port.layout.kind) {
      this.port.resize(w, h);
    } else {
      this.skip();
      this.rebuild();
    }
    // Resizing clears the canvas, so draw now rather than flash black until the next frame.
    this.port.tick(0, this.time);
    this.app.render();
  };

  private onVisibility = () => {
    this.sounds.setPaused(document.hidden);
    if (document.hidden) {
      this.app.ticker.stop();
      this.skip();
    } else {
      this.app.ticker.start();
    }
  };

  private hit(e: MouseEvent) {
    const box = this.app.canvas.getBoundingClientRect();
    return pick(this.port.targets(), e.clientX - box.left, e.clientY - box.top);
  }

  private onClick = (e: MouseEvent) => {
    const id = this.hit(e);
    if (id) this.tell(() => this.options.onPickPlayer?.(id));
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') this.app.canvas.style.cursor = this.hit(e) ? 'pointer' : '';
  };
}
