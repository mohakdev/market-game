import { describe, expect, it } from 'vitest';
import { checkInvariants } from '../../rules/test/helpers.ts';
import { Harness } from './helpers.ts';

describe('bot games', () => {
  it.each([3, 4, 5, 6])('plays to the end with one person watching and %i seats', (count) => {
    const h = new Harness({}, count);
    const me = h.enter('Me');
    for (let i = 1; i < count; i++) h.say(me, { type: 'addBot' });
    h.say(me, { type: 'startGame' });
    // Leaving hands the seat to a stand-in, so every seat is now played by a bot.
    h.say(me, { type: 'leave' });
    h.enter('Me', 'secret-token-00000001');
    h.host.disconnect(me);

    let phase = '';
    let since = h.clock.time;
    let shortest = Infinity;
    const begun = h.clock.time;
    while (h.phase !== 'finished') {
      h.clock.advance(100);
      checkInvariants(h.state);
      const now = `${h.state.round} ${h.phase}`;
      if (now === phase) continue;
      if (phase) shortest = Math.min(shortest, h.clock.time - since);
      phase = now;
      since = h.clock.time;
      // Keep the room alive without taking the seat back for long.
      if (h.phase === 'market') { h.enter('Me', 'secret-token-00000001'); h.host.disconnect(me); }
    }
    expect(h.errors).toEqual([]);
    expect(h.state.round).toBe(h.state.totalRounds);
    expect(shortest).toBeGreaterThanOrEqual(1_400);
    expect(h.clock.time - begun).toBeLessThan(h.state.totalRounds * 185_000);
    expect(h.state.log.some((e) => e.type === 'crateSealed')).toBe(true);
  });

  it('has bots pack, bribe and inspect over several games', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 6; seed++) {
      const h = new Harness({ timeScale: 0.1 }, seed);
      const me = h.enter('Me');
      for (let i = 0; i < 4; i++) h.say(me, { type: 'addBot' });
      h.say(me, { type: 'startGame' });
      h.until('finished');
      for (const e of h.state.log) seen.add(e.type);
      expect(h.errors).toEqual([]);
    }
    for (const type of ['crateSealed', 'dealOffered', 'dealMade', 'crateOpened', 'goodsSold']) expect(seen).toContain(type);
  });
});
