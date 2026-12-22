import { describe, expect, it } from 'vitest';
import { CRATE_OPEN_MS } from '@black-market/shared';
import { Harness } from './helpers.ts';

describe('phase clock', () => {
  it('ends a phase on time, once', () => {
    const { h, ids } = Harness.people();
    const { phaseEndsAt } = h.last(ids[0]!, 'view');
    h.clock.advance(phaseEndsAt! - h.clock.time - 1);
    expect(h.phase).toBe('market');
    h.clock.advance(1);
    expect(h.phase).toBe('pack');
    h.clock.advance(44_000);
    expect(h.phase).toBe('pack');
  });

  it('ends early when everyone is ready, and the old deadline does nothing', () => {
    const { h, ids } = Harness.people();
    const deadline = h.last(ids[0]!, 'view').phaseEndsAt!;
    for (const id of ids) expect(h.act(id, { type: 'setReady', ready: true })).toBeNull();
    expect(h.phase).toBe('market');
    h.clock.advance(1_600);
    expect(h.phase).toBe('pack');
    h.clock.advance(deadline - h.clock.time + 50);
    expect(h.phase).toBe('pack');
  });

  it('lets someone change their mind before the pause runs out', () => {
    const { h, ids } = Harness.people();
    h.clock.advance(3_000);
    for (const id of ids) h.act(id, { type: 'setReady', ready: true });
    h.clock.advance(300);
    h.act(ids[0]!, { type: 'setReady', ready: false });
    h.clock.advance(5_000);
    expect(h.phase).toBe('market');
  });

  it('refuses a move that arrives after the deadline but before the timer runs', () => {
    const { h } = Harness.people();
    h.until('pack');
    const id = h.roles().merchants[0]!;
    h.clock.stall(h.last(id, 'view').phaseEndsAt! - h.clock.time);
    expect(h.act(id, { type: 'packCrate', items: ['tea'], declared: 'tea' })).toMatchObject({ code: 'wrong_phase' });
    expect(h.phase).toBe('deals');
    h.clock.advance(1_000);
    expect(h.phase).toBe('deals');
  });

  it('accepts a move one millisecond before the deadline', () => {
    const { h } = Harness.people();
    h.until('pack');
    const id = h.roles().merchants[0]!;
    h.clock.advance(h.last(id, 'view').phaseEndsAt! - h.clock.time - 1);
    expect(h.act(id, { type: 'packCrate', items: ['tea'], declared: 'tea' })).toBeNull();
    h.clock.advance(1);
    expect(h.state.crates[id]).toBeDefined();
  });

  it('does not carry a late Ready into the next phase', () => {
    const { h, ids } = Harness.people();
    h.clock.advance(h.last(ids[0]!, 'view').phaseEndsAt! - h.clock.time);
    expect(h.act(ids[0]!, { type: 'setReady', ready: true })).toMatchObject({ code: 'wrong_phase' });
    expect(h.state.ready).toEqual([]);
  });

  it('leaves time to watch a crate open', () => {
    const { h } = Harness.people();
    h.until('pack');
    const { officer, merchants } = h.roles();
    h.act(merchants[0]!, { type: 'packCrate', items: ['tea'], declared: 'tea' });
    h.until('inspection');
    expect(h.act(officer, { type: 'inspectCrate', crateOf: merchants[0]! })).toBeNull();
    h.act(officer, { type: 'setReady', ready: true });
    h.clock.advance(CRATE_OPEN_MS - 1);
    expect(h.phase).toBe('inspection');
    h.clock.advance(1);
    expect(h.phase).toBe('reveal');
  });

  it('closes only this room if its clock fails', () => {
    const { h } = Harness.people();
    Object.assign(h.host, { state: { ...h.state, players: null } });
    h.clock.advance(25_000);
    expect(h.errors).toHaveLength(1);
    expect(h.shutDown).toBe('error');
    expect(h.clock.pending).toBe(0);
  });
});
