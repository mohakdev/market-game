import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CLOSE_CODES, JOIN_ERRORS } from '@black-market/shared';
import type { ClientMessage, JoinOptions } from '@black-market/shared';
import { NetClient } from './client.ts';
import type { LinkEvents } from './link.ts';

function setup() {
  const calls: { code: string | null; options: JoinOptions; events: LinkEvents; sent: ClientMessage[]; closed: boolean }[] = [];
  let failure: unknown = null;
  const client = new NetClient(async (code, options, events) => {
    if (failure) throw failure;
    const call = { code, options, events, sent: [] as ClientMessage[], closed: false };
    calls.push(call);
    return { send: (m) => void call.sent.push(m), close: () => { call.closed = true; } };
  });
  const seat = () => calls.at(-1)!.events.onMessage({ type: 'seated', playerId: 'p1', seatToken: 'secret-token-123', roomCode: 'BCDF' });
  return { client, calls, seat, fail: (e: unknown) => { failure = e; } };
}
const coded = (message: string, code: number) => Object.assign(new Error(message), { code });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test('a dropped connection rejoins with the seat token', async () => {
  const { client, calls, seat } = setup();
  await client.createRoom(' Ana ');
  seat();
  calls[0]!.events.onClose(1006, undefined);
  expect(client.getState().connection).toBe('reconnecting');
  await vi.advanceTimersByTimeAsync(400);
  expect(client.getState().connection).toBe('online');
  expect(calls[1]).toMatchObject({ code: 'BCDF', options: { nickname: 'Ana', seatToken: 'secret-token-123' } });
});

test('keeps retrying while the server is unreachable, and stops when the room is gone', async () => {
  const { client, calls, seat, fail } = setup();
  await client.createRoom('Ana');
  seat();
  fail(new Error('network'));
  calls[0]!.events.onClose(1006, undefined);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(client.getState().connection).toBe('reconnecting');
  fail(coded('not found', 522));
  await vi.advanceTimersByTimeAsync(6_000);
  expect(client.getState()).toMatchObject({ connection: 'closed', problem: expect.stringContaining('does not exist') });
});

test('an attempt that never answers does not stop the retries', async () => {
  const events: LinkEvents[] = [];
  let hang = false;
  const client = new NetClient((_code, _options, e) => {
    events.push(e);
    return hang ? new Promise(() => {}) : Promise.resolve({ send: () => {}, close: () => {} });
  });
  await client.createRoom('Ana');
  events[0]!.onMessage({ type: 'seated', playerId: 'p1', seatToken: 'secret-token-123', roomCode: 'BCDF' });
  hang = true;
  events[0]!.onClose(1006, undefined);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(events.length).toBeGreaterThan(20);
  hang = false;
  await vi.advanceTimersByTimeAsync(25_000);
  expect(client.getState().connection).toBe('online');
});

test.each([CLOSE_CODES.removed, CLOSE_CODES.replaced, CLOSE_CODES.roomClosed])('close code %i is final', async (code) => {
  const { client, calls, seat } = setup();
  await client.joinRoom('bcdf', 'Ana');
  expect(calls[0]!.code).toBe('BCDF');
  seat();
  calls[0]!.events.onClose(code, undefined);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(client.getState().connection).toBe('closed');
  expect(calls).toHaveLength(1);
});

test('a refused join rejects with the server reason', async () => {
  const { client, fail } = setup();
  fail(coded('That game has already started.', JOIN_ERRORS.started));
  await expect(client.joinRoom('BCDF', 'Ana')).rejects.toThrow('already started');
  expect(client.getState()).toMatchObject({ connection: 'idle', problem: 'That game has already started.' });
});

test('actions resolve with their own result, and fail cleanly when the line drops', async () => {
  const { client, calls, seat } = setup();
  await client.createRoom('Ana');
  seat();
  const one = client.act({ type: 'setReady', ready: true });
  const two = client.act({ type: 'setReady', ready: false });
  calls[0]!.events.onMessage({ type: 'actionResult', requestId: 2, error: null });
  expect(await two).toBeNull();
  calls[0]!.events.onClose(1006, undefined);
  expect((await one)?.message).toContain('dropped');
});

test('phase end is converted to this device clock', async () => {
  const { client, calls } = setup();
  await client.createRoom('Ana');
  vi.setSystemTime(1_000_000);
  calls[0]!.events.onMessage({ type: 'view', view: {} as never, phaseEndsAt: 5_500, serverNow: 5_000 });
  expect(client.getState().phaseEndsAt).toBe(1_000_500);
});

test('leaving ignores anything the old connection says later', async () => {
  const { client, calls, seat } = setup();
  await client.createRoom('Ana');
  seat();
  client.leave();
  expect(calls[0]!.sent.at(-1)).toEqual({ type: 'leave' });
  calls[0]!.events.onMessage({ type: 'notice', message: 'late' });
  calls[0]!.events.onClose(CLOSE_CODES.left, undefined);
  expect(client.getState()).toMatchObject({ connection: 'idle', notices: [], roomCode: null });
});
