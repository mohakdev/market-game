import { afterAll, beforeAll, expect, it } from 'vitest';
import { Client } from '@colyseus/sdk';
import type { Room } from '@colyseus/sdk';
import { CLOSE_CODES, JOIN_ERRORS } from '@black-market/shared';
import type { ClientMessage, ServerMessage } from '@black-market/shared';
import { startApp } from '../src/app.ts';
import type { App } from '../src/app.ts';

let app: App;
let client: Client;
beforeAll(async () => {
  app = await startApp({ port: 0, timeScale: 0.02, roomsPerTenMinutes: 4 });
  client = new Client(`http://localhost:${app.port}`);
});
afterAll(() => app.stop());

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

class Player {
  room: Room;
  inbox: ServerMessage[] = [];
  closedWith: number | null = null;
  constructor(room: Room) {
    this.room = room;
    room.reconnection.enabled = false;
    room.onMessage('m', (m: ServerMessage) => this.inbox.push(m));
    room.onLeave((code: number) => { this.closedWith = code; });
  }
  send(message: ClientMessage) { this.room.send('m', message); }
  last<T extends ServerMessage['type']>(type: T) {
    return this.inbox.findLast((m) => m.type === type) as Of<T> | undefined;
  }
}

async function until<T>(check: () => T | null | undefined | false, ms = 5_000): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end;) {
    const value = check();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 5));
  }
  throw new Error(`Timed out waiting for ${check}`);
}

it('plays over real sockets, with refreshes, second tabs and a finish', async () => {
  const a = new Player(await client.create('port', { nickname: 'Ann' }));
  const { roomCode } = await until(() => a.last('seated'));
  expect(roomCode).toMatch(/^[A-Z]{4}$/);
  const b = new Player(await client.joinById(roomCode.toLowerCase(), { nickname: 'Ann' }));
  const c = new Player(await client.joinById(roomCode, { nickname: 'Cy' }));
  const seat = await until(() => b.last('seated'));
  await until(() => a.last('room')?.seats.length === 3);
  expect(a.last('room')!.seats.map((s) => s.name)).toEqual(['Ann', 'Ann 2', 'Cy']);
  expect(JSON.stringify([a.inbox, c.inbox])).not.toContain(seat.seatToken);

  // Rubbish is answered, not punished.
  a.room.send('m', { type: 'nonsense' });
  a.room.send('unknown-type', { x: 1 });
  await until(() => a.inbox.filter((m) => m.type === 'notice').length === 2);

  b.send({ type: 'chat', to: seat.playerId === 'p2' ? 'p1' : 'p2', text: 'just us' });
  await until(() => a.last('chat'));
  a.send({ type: 'startGame' });
  await until(() => b.last('view'));

  // A second tab takes over and the first is told.
  const options = { nickname: 'Ann', seatToken: seat.seatToken };
  const b2 = new Player(await client.joinById(roomCode, options));
  await until(() => b.closedWith);
  expect(b.closedWith).toBe(CLOSE_CODES.replaced);
  expect(b.last('notice')?.message).toContain('somewhere else');
  expect(await until(() => b2.last('seated'))).toMatchObject({ playerId: seat.playerId });
  expect((await until(() => b2.last('chatHistory'))).messages.map((m) => m.text)).toEqual(['just us']);

  // A dropped connection, then a refresh.
  b2.room.connection.close();
  await until(() => a.last('room')?.seats[1]?.connected === false);
  const b3 = new Player(await client.joinById(roomCode, options));
  await until(() => b3.last('view'));
  await until(() => a.last('room')?.seats[1]?.connected);

  await expect(client.joinById(roomCode, { nickname: 'Late' })).rejects.toMatchObject({ code: JOIN_ERRORS.started });
  await expect(client.joinById(roomCode, { nickname: '' })).rejects.toMatchObject({ code: JOIN_ERRORS.badOptions });

  b3.send({ type: 'action', requestId: 77, action: { type: 'setReady', ready: true } });
  await until(() => b3.last('actionResult')?.requestId === 77);

  await until(() => a.last('view')?.view.phase === 'finished', 30_000);
  await until(() => c.last('view')?.view.winners);
  expect(JSON.stringify(c.inbox)).not.toContain('just us');

  c.send({ type: 'leave' });
  expect(await until(() => c.closedWith)).toBe(CLOSE_CODES.left);
}, 45_000);

it('survives the only person refreshing', async () => {
  const a = new Player(await client.create('port', { nickname: 'Solo' }));
  const { roomCode, seatToken } = await until(() => a.last('seated'));
  a.room.connection.close();
  await until(() => a.closedWith);
  await new Promise((r) => setTimeout(r, 1_500));
  const again = new Player(await client.joinById(roomCode, { nickname: 'Solo', seatToken }));
  expect((await until(() => again.last('room'))).hostId).toBe('p1');
});

it('refuses public matchmaking, unknown rooms and too many rooms', async () => {
  await expect(client.joinOrCreate('port', { nickname: 'X' })).rejects.toThrow();
  await expect(client.join('port', { nickname: 'X' })).rejects.toThrow();
  await expect(client.joinById('ZZZZ', { nickname: 'X' })).rejects.toThrow(/not found/);
  await client.create('port', { nickname: 'X' });
  await client.create('port', { nickname: 'X' });
  await expect(client.create('port', { nickname: 'X' })).rejects.toMatchObject({ code: 429 });
});

it('serves health, security headers and a body limit', async () => {
  const base = `http://localhost:${app.port}`;
  const health = await fetch(`${base}/api/health`);
  expect(await health.json()).toEqual({ ok: true });
  expect(health.headers.get('content-security-policy')).toContain(`ws://localhost:${app.port}`);
  expect((await fetch(`${base}/nope`)).status).toBe(404);
  const big = await fetch(`${base}/matchmake/create/port`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nickname: 'x'.repeat(9_000) }),
  });
  expect(big.status).toBe(413);
});
