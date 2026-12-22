/** Named sounds, synthesised with WebAudio. Give a name a URL in SOUND_FILES to play a file instead. */

export type SoundName =
  | 'slide' | 'rattle' | 'creak' | 'pop' | 'honest' | 'alarm' | 'coins' | 'bell' | 'spark' | 'steps' | 'gate' | 'fanfare';

export const SOUND_FILES: Partial<Record<SoundName | 'ambience', string>> = {};

const VOLUME = 0.32;

interface Kit {
  ctx: AudioContext;
  out: GainNode;
  noise: AudioBuffer;
}

/** One enveloped oscillator note. */
function tone(k: Kit, at: number, freq: number, length: number, gain: number, type: OscillatorType = 'sine', slideTo?: number) {
  const osc = k.ctx.createOscillator();
  const env = k.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + length);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.012, length / 4));
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(env).connect(k.out);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

/** A burst of filtered noise: thuds, scrapes, air. */
function hiss(k: Kit, at: number, length: number, gain: number, freq: number, q = 1, type: BiquadFilterType = 'bandpass', slideTo?: number) {
  const src = k.ctx.createBufferSource();
  const filter = k.ctx.createBiquadFilter();
  const env = k.ctx.createGain();
  src.buffer = k.noise;
  src.loop = true;
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, at);
  if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, at + length);
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(gain, at + Math.min(0.03, length / 3));
  env.gain.exponentialRampToValueAtTime(0.0001, at + length);
  src.connect(filter).connect(env).connect(k.out);
  src.start(at, Math.random());
  src.stop(at + length + 0.02);
}

const RECIPES: Record<SoundName, (k: Kit, t: number) => void> = {
  slide: (k, t) => {
    hiss(k, t, 0.9, 0.22, 260, 1.4, 'bandpass', 420);
    for (let i = 0; i < 4; i++) hiss(k, t + 0.1 + i * 0.19, 0.07, 0.16, 140, 2);
    tone(k, t + 0.92, 95, 0.14, 0.3, 'sine', 55);
  },
  rattle: (k, t) => {
    for (const [i, d] of [0, 0.07, 0.13, 0.22, 0.28].entries()) {
      hiss(k, t + d, 0.05, 0.3 - i * 0.03, 900 + (i % 2) * 500, 3);
      tone(k, t + d, 150 + (i % 3) * 30, 0.06, 0.18, 'triangle', 90);
    }
  },
  creak: (k, t) => {
    tone(k, t, 190, 0.34, 0.05, 'sawtooth', 270);
    hiss(k, t, 0.34, 0.07, 1500, 7, 'bandpass', 2100);
  },
  pop: (k, t) => {
    tone(k, t, 210, 0.2, 0.7, 'sine', 52);
    hiss(k, t, 0.13, 0.5, 1300, 0.7);
    hiss(k, t + 0.02, 0.5, 0.12, 3200, 0.6, 'highpass');
  },
  honest: (k, t) => [523, 659, 784, 1047].forEach((f, i) => {
    tone(k, t + i * 0.085, f, 0.9, 0.17);
    tone(k, t + i * 0.085, f * 2, 0.4, 0.05);
  }),
  alarm: (k, t) => {
    for (let i = 0; i < 3; i++) {
      tone(k, t + i * 0.3, 660, 0.15, 0.13, 'square');
      tone(k, t + i * 0.3 + 0.15, 470, 0.15, 0.13, 'square');
    }
    tone(k, t, 82, 0.8, 0.3, 'triangle');
  },
  coins: (k, t) => {
    for (let i = 0; i < 6; i++) {
      const at = t + i * 0.07 + Math.random() * 0.02;
      tone(k, at, 2100 + Math.random() * 900, 0.16, 0.11);
      tone(k, at, 3900 + Math.random() * 700, 0.09, 0.05);
    }
  },
  bell: (k, t) => [1, 2.01, 2.76, 5.4].forEach((m, i) => tone(k, t, 392 * m, 1.7 / (i + 1) + 0.2, 0.22 / (i + 1))),
  spark: (k, t) => { tone(k, t, 880, 0.12, 0.09, 'triangle', 1320); tone(k, t + 0.09, 1320, 0.22, 0.07); },
  steps: (k, t) => { for (let i = 0; i < 4; i++) hiss(k, t + i * 0.26, 0.07, 0.13, 320 + (i % 2) * 90, 1.4); },
  gate: (k, t) => { hiss(k, t, 0.45, 0.1, 700, 5, 'bandpass', 1100); tone(k, t + 0.42, 130, 0.12, 0.2, 'triangle', 80); },
  fanfare: (k, t) => [[392, 0], [523, 0.16], [659, 0.32], [784, 0.48], [659, 0.68], [784, 0.82], [1047, 1]].forEach(([f, d], i) => {
    const long = i === 6 ? 1.4 : 0.26;
    tone(k, t + d!, f!, long, 0.13, 'triangle');
    tone(k, t + d!, f! / 2, long, 0.09, 'sawtooth');
    tone(k, t + d!, f! * 1.5, long, 0.06);
  }),
};

/** Water, a low harbour hum and slow swells. Returns a stop function. */
function ambience(k: Kit): () => void {
  const src = k.ctx.createBufferSource();
  const low = k.ctx.createBiquadFilter();
  const level = k.ctx.createGain();
  const swell = k.ctx.createOscillator();
  const depth = k.ctx.createGain();
  src.buffer = k.noise;
  src.loop = true;
  src.playbackRate.value = 0.6;
  low.type = 'lowpass';
  low.frequency.value = 340;
  level.gain.value = 0.11;
  swell.frequency.value = 0.13;
  depth.gain.value = 0.055;
  swell.connect(depth).connect(level.gain);
  src.connect(low).connect(level).connect(k.out);
  src.start();
  swell.start();
  return () => { src.stop(); swell.stop(); };
}

export interface Sounds {
  play(name: SoundName): void;
  setMuted(muted: boolean): void;
  /** Silence while the page is hidden. */
  setPaused(paused: boolean): void;
  destroy(): void;
}

/** Never throws. Stays silent until the first tap or key press, as browsers require. */
export function createSounds(): Sounds {
  let kit: Kit | null = null;
  let muted = false;
  let paused = false;
  let dead = false;
  let stopAmbience: (() => void) | null = null;
  const files = new Map<string, AudioBuffer>();
  const gestures = ['pointerup', 'keydown', 'touchend'] as const;

  const quietly = (run: () => void) => {
    try { run(); } catch { /* Sound is optional: the game carries on without it. */ }
  };

  const playFile = (k: Kit, buffer: AudioBuffer, loop: boolean) => {
    const src = k.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = loop;
    src.connect(k.out);
    src.start();
    return () => src.stop();
  };

  const sync = () => quietly(() => {
    if (!kit) return;
    kit.out.gain.setTargetAtTime(muted ? 0 : VOLUME, kit.ctx.currentTime, 0.05);
    const run = paused ? kit.ctx.suspend() : kit.ctx.resume();
    run.catch(() => {});
  });

  const forget = () => gestures.forEach((g) => window.removeEventListener(g, unlock, true));

  function unlock() {
    forget();
    quietly(() => {
      if (dead || kit || typeof AudioContext === 'undefined') return;
      const ctx = new AudioContext();
      const out = ctx.createGain();
      out.gain.value = 0;
      out.connect(ctx.destination);
      const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      kit = { ctx, out, noise };
      const k = kit;
      sync();
      if (!SOUND_FILES.ambience) stopAmbience = ambience(k);
      for (const [name, url] of Object.entries(SOUND_FILES)) {
        fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)).then((buffer) => {
          if (dead) return;
          files.set(name, buffer);
          if (name === 'ambience') stopAmbience = playFile(k, buffer, true);
        }).catch(() => {});
      }
    });
  }
  gestures.forEach((g) => window.addEventListener(g, unlock, true));

  return {
    play(name) {
      if (!kit || muted || paused || dead) return;
      const k = kit;
      const file = files.get(name);
      quietly(() => (file ? playFile(k, file, false) : RECIPES[name](k, k.ctx.currentTime + 0.01)));
    },
    setMuted(value) { muted = value; sync(); },
    setPaused(value) { paused = value; sync(); },
    destroy() {
      dead = true;
      forget();
      quietly(() => stopAmbience?.());
      quietly(() => { kit?.ctx.close().catch(() => {}); });
      kit = null;
    },
  };
}
