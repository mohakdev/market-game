import { describe, expect, it } from 'vitest';
import { CueQueue } from './queue.ts';

function setUp(length = 1) {
  const log: string[] = [];
  let idle = 0;
  const queue = new CueQueue<string>(
    (cue) => ({ duration: length, update: () => log.push(`u${cue}`), finish: () => log.push(`f${cue}`) }),
    () => length,
    () => { idle++; },
  );
  const finished = () => log.filter((l) => l.startsWith('f')).join();
  return { queue, log, finished, idles: () => idle };
}

describe('CueQueue', () => {
  it('plays in order, finishes each once, then reports idle once', () => {
    const { queue, finished, idles } = setUp();
    queue.push(['a', 'b']);
    for (let i = 0; i < 30; i++) queue.tick(0.1);
    expect(finished()).toBe('fa,fb');
    expect(idles()).toBe(1);
    expect(queue.idle).toBe(true);
  });

  it('carries a long frame over into the next step', () => {
    const { queue, finished } = setUp();
    queue.push(['a', 'b', 'c']);
    queue.tick(2.5);
    expect(finished()).toBe('fa,fb');
  });

  it('speeds up when behind, up to a limit', () => {
    const { queue } = setUp(3);
    queue.push(['a']);
    expect(queue.speed).toBe(1);
    queue.push(['b', 'c']);
    expect(queue.speed).toBeCloseTo(9 / 3.2);
    queue.push(['d', 'e', 'f', 'g', 'h']);
    expect(queue.speed).toBe(3);
  });

  it('flush finishes the running step and everything waiting, exactly once', () => {
    const { queue, finished } = setUp();
    queue.push(['a', 'b', 'c']);
    queue.tick(0.5);
    queue.flush();
    queue.tick(1);
    expect(finished()).toBe('fa,fb,fc');
  });

  it('flush still finishes the rest when one step breaks', () => {
    const done: string[] = [];
    const queue = new CueQueue<string>(
      (cue) => ({ duration: 1, update() {}, finish() { if (cue === 'b') throw new Error('broken'); done.push(cue); } }),
      () => 1, () => {},
    );
    queue.push(['a', 'b', 'c']);
    expect(() => queue.flush()).toThrow('broken');
    expect(done).toEqual(['a', 'c']);
    expect(queue.idle).toBe(true);
  });
});
