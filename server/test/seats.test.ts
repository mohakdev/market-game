import { describe, expect, it } from 'vitest';
import { CLOSE_CODES, JOIN_ERRORS } from '@black-market/shared';
import { Harness } from './helpers.ts';

describe('lobby', () => {
  it('makes the first person host and numbers duplicate names', () => {
    const h = new Harness();
    const a = h.enter('Sam');
    const b = h.enter('sam');
    const c = h.enter('Sixteen letters!');
    const d = h.enter('Sixteen letters!');
    const room = h.last(a, 'room');
    expect(room.hostId).toBe(a);
    expect(room.seats.map((s) => s.name)).toEqual(['Sam', 'sam 2', 'Sixteen letters!', 'Sixteen letter 2']);
    expect(new Set([a, b, c, d]).size).toBe(4);
  });

  it('strips hidden characters from names', () => {
    const h = new Harness();
    const a = h.enter('\u202eevil\u0007');
    h.enter('\u200b\u200d');
    expect(h.last(a, 'room').seats.map((s) => s.name)).toEqual(['evil', 'Smuggler']);
  });

  it('lets only the host add bots, remove seats and start', () => {
    const h = new Harness();
    const a = h.enter('A');
    const b = h.enter('B');
    for (const message of [{ type: 'addBot' }, { type: 'removeSeat', playerId: a }, { type: 'startGame' }] as const) h.say(b, message);
    expect(h.last(a, 'room').seats).toHaveLength(2);
    h.say(a, { type: 'startGame' });
    expect(h.last(a, 'notice').message).toContain('at least 3');
    h.say(a, { type: 'addBot' });
    expect(h.last(b, 'room').seats[2]).toMatchObject({ control: 'bot' });
    h.say(a, { type: 'removeSeat', playerId: b });
    expect(h.closed).toEqual([{ id: b, code: CLOSE_CODES.removed }]);
    h.say(a, { type: 'addBot' });
    h.say(a, { type: 'startGame' });
    expect(h.last(a, 'room').started).toBe(true);
    expect(h.view(a).phase).toBe('market');
  });

  it('refuses a seventh player, and strangers once started', () => {
    const h = new Harness();
    const ids = Array.from({ length: 6 }, (_, i) => h.enter(`N${i}`));
    expect(h.host.join({ nickname: 'X' })).toMatchObject({ ok: false, code: JOIN_ERRORS.full });
    h.say(ids[0]!, { type: 'startGame' });
    expect(h.host.join({ nickname: 'X' })).toMatchObject({ ok: false, code: JOIN_ERRORS.started });
    expect(h.host.join({ nickname: 'X', seatToken: 'x'.repeat(20) })).toMatchObject({ ok: false, code: JOIN_ERRORS.started });
  });

  it('moves the host on when they leave, and after a long disconnect', () => {
    const h = new Harness();
    const [a, b, c] = [h.enter('A'), h.enter('B'), h.enter('C')];
    h.say(a, { type: 'leave' });
    expect(h.last(c, 'room').hostId).toBe(b);
    h.host.disconnect(b);
    h.clock.advance(19_000);
    expect(h.last(c, 'room').hostId).toBe(b);
    h.clock.advance(2_000);
    // The role moves on, but someone sharing the link from another app keeps their seat.
    expect(h.last(c, 'room')).toMatchObject({ hostId: c, seats: [{ playerId: b, connected: false }, { playerId: c }] });
    h.clock.advance(135_000);
    expect(h.last(c, 'room').seats).toHaveLength(1);
  });

  it('gives the host role back to whoever opened the room', () => {
    const h = new Harness();
    const [a, b] = [h.enter('A'), h.enter('B')];
    h.host.disconnect(a);
    h.clock.advance(60_000);
    expect(h.last(b, 'room').hostId).toBe(b);
    expect(h.enter('A', h.token(a))).toBe(a);
    expect(h.last(b, 'room').hostId).toBe(a);
  });

  it('lets someone who was away at the start take their seat back mid-game', () => {
    const h = new Harness();
    const [a, b, c] = [h.enter('A'), h.enter('B'), h.enter('C')];
    h.host.disconnect(c);
    h.clock.advance(30_000);
    h.say(a, { type: 'startGame' });
    expect(h.seatInfo(b, c)?.control).toBe('standIn');
    h.enter('C', h.token(c));
    expect(h.seatInfo(b, c)?.control).toBe('human');
  });

  it('closes a lobby nobody touches, but never a game in progress', () => {
    const h = new Harness({ idleRoomMs: 60_000 });
    h.enter('A');
    h.clock.advance(61_000);
    expect(h.shutDown).toBe('empty');
    const { h: g } = Harness.people(3, { idleRoomMs: 1_000 });
    g.clock.advance(30_000);
    expect(g.shutDown).toBeNull();
  });

  it('gives a refreshed player the same seat in the lobby', () => {
    const h = new Harness();
    const a = h.enter('A');
    h.host.disconnect(a);
    h.clock.advance(10_000);
    expect(h.enter('ignored', h.token(a))).toBe(a);
    h.clock.advance(60_000);
    expect(h.last(a, 'room')).toMatchObject({ hostId: a, seats: [{ name: 'A', connected: true }] });
  });

  it('answers malformed messages without breaking', () => {
    const { h, ids } = Harness.people();
    for (const junk of [null, undefined, 7, 'x', [], {}, { type: 'nope' }, { type: 'chat' }, { type: 'action' }]) {
      h.host.receive(ids[0]!, junk);
    }
    expect(h.of(ids[0]!, 'notice').length).toBe(9);
    h.host.receive(ids[0]!, { type: 'action', requestId: 5, action: { type: 'steal' } });
    expect(h.last(ids[0]!, 'actionResult')).toMatchObject({ requestId: 5, error: { code: 'invalid' } });
  });
});

describe('disconnecting during a game', () => {
  it('hands over to a stand-in, then back', () => {
    const { h, ids } = Harness.people();
    const [a, b] = ids as [string, string];
    h.host.disconnect(b);
    expect(h.seatInfo(a, b)).toMatchObject({ connected: false, control: 'human' });
    h.clock.advance(20_100);
    expect(h.seatInfo(a, b)).toMatchObject({ connected: false, control: 'standIn' });
    const before = h.sent.length;
    expect(h.enter('B', h.token(b))).toBe(b);
    const mine = h.sent.slice(before).filter((s) => s.to === b).map((s) => s.message.type);
    expect(mine).toEqual(['seated', 'room', 'view', 'chatHistory']);
    expect(h.seatInfo(a, b)).toMatchObject({ connected: true, control: 'human' });
  });

  it('stands in at once for someone who leaves, who may still return', () => {
    const { h, ids } = Harness.people();
    h.say(ids[1]!, { type: 'leave' });
    expect(h.closed).toEqual([{ id: ids[1], code: CLOSE_CODES.left }]);
    expect(h.seatInfo(ids[0]!, ids[1]!)).toMatchObject({ control: 'standIn' });
    h.enter('B', h.token(ids[1]!));
    expect(h.seatInfo(ids[0]!, ids[1]!)).toMatchObject({ control: 'human', connected: true });
  });

  it('gives back the choice if the stand-in had readied up', () => {
    const { h, ids } = Harness.people();
    h.until('deals');
    h.say(ids[1]!, { type: 'leave' });
    h.clock.advance(5_000);
    expect(h.state.ready).toContain(ids[1]);
    h.enter('B', h.token(ids[1]!));
    expect(h.state.ready).not.toContain(ids[1]);
  });

  it('keeps a crate the person had packed', () => {
    const { h } = Harness.people();
    h.until('pack');
    const id = h.roles().merchants[0]!;
    expect(h.act(id, { type: 'packCrate', items: ['gems'], declared: 'tea' })).toBeNull();
    h.say(id, { type: 'leave' });
    h.clock.advance(15_000);
    expect(h.state.crates[id]).toEqual({ items: ['gems'], declared: 'tea' });
    expect(h.state.ready).toContain(id);
  });

  it('keeps an empty room for three minutes, and a refresh saves it', () => {
    const { h, ids } = Harness.people();
    for (const id of ids) h.host.disconnect(id);
    h.clock.advance(170_000);
    expect(h.shutDown).toBeNull();
    h.enter('A', h.token(ids[0]!));
    h.clock.advance(200_000);
    expect(h.shutDown).toBeNull();
    h.host.disconnect(ids[0]!);
    h.clock.advance(181_000);
    expect(h.shutDown).toBe('empty');
    expect(h.clock.pending).toBe(0);
  });

  it('drops a room nobody ever reached', () => {
    const h = new Harness();
    h.clock.advance(21_000);
    expect(h.shutDown).toBe('empty');
  });
});

describe('playing again', () => {
  it('returns to the lobby with the same seats, then starts afresh', () => {
    const { h, ids } = Harness.people();
    const [a, b, c] = ids as [string, string, string];
    h.say(a, { type: 'playAgain' });
    expect(h.last(a, 'notice').message).toContain('not over');
    h.host.disconnect(c);
    h.until('finished');
    h.say(b, { type: 'playAgain' });
    expect(h.last(b, 'notice').message).toContain('Only the host');
    h.say(a, { type: 'playAgain' });
    expect(h.last(a, 'room')).toMatchObject({ started: false, hostId: a });
    expect(h.last(a, 'room').seats).toHaveLength(3);
    h.clock.advance(151_000);
    expect(h.last(a, 'room').seats).toHaveLength(2);
    h.enter('New');
    h.say(a, { type: 'startGame' });
    expect(h.view(b)).toMatchObject({ round: 1, phase: 'market', deals: [] });
  });
});
