/** Plays cues one after another. Pure: time comes in through `tick`. */

export interface Step {
  /** Seconds at normal speed. */
  duration: number;
  update(t: number): void;
  /** Puts everything where the step would have left it. Called exactly once, even if never updated. */
  finish(): void;
}

/** Seconds of waiting animation we accept before speeding up. */
const COMFORTABLE = 3.2;
const MAX_SPEED = 3;

export class CueQueue<C> {
  private waiting: C[] = [];
  private current: Step | null = null;
  private time = 0;
  private readonly make: (cue: C) => Step;
  private readonly estimate: (cue: C) => number;
  private readonly onIdle: () => void;

  constructor(make: (cue: C) => Step, estimate: (cue: C) => number, onIdle: () => void) {
    this.make = make;
    this.estimate = estimate;
    this.onIdle = onIdle;
  }

  get idle() {
    return !this.current && this.waiting.length === 0;
  }

  /** Seconds left to play at normal speed. */
  get backlog() {
    const now = this.current ? this.current.duration - this.time : 0;
    return this.waiting.reduce((sum, cue) => sum + this.estimate(cue), now);
  }

  get speed() {
    return Math.min(MAX_SPEED, Math.max(1, this.backlog / COMFORTABLE));
  }

  push(cues: C[]) {
    this.waiting.push(...cues);
  }

  tick(seconds: number) {
    if (this.idle) return;
    let left = seconds * this.speed;
    while (left > 0) {
      if (!this.current) {
        const cue = this.waiting.shift();
        if (cue === undefined) break;
        this.current = this.make(cue);
        this.time = 0;
      }
      const step = this.current;
      const use = Math.min(left, step.duration - this.time);
      this.time += use;
      left -= use;
      if (this.time >= step.duration) {
        this.current = null;
        step.finish();
      } else {
        step.update(this.time);
      }
    }
    if (this.idle) this.onIdle();
  }

  /** Completes everything at once, in order. One broken step does not stop the rest. */
  flush() {
    const errors: unknown[] = [];
    const end = (step: () => Step) => {
      try { step().finish(); } catch (error) { errors.push(error); }
    };
    const { current, waiting } = this;
    this.current = null;
    this.waiting = [];
    if (current) end(() => current);
    for (const cue of waiting) end(() => this.make(cue));
    if (errors.length) throw errors[0];
  }
}
