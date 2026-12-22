import { afterAll, beforeAll, expect, it } from 'vitest';
import { startApp } from '../src/app.ts';
import type { App } from '../src/app.ts';

let app: App;
beforeAll(async () => {
  app = await startApp({ port: 0, trustedProxies: 1, visitorHeader: 'CF-Connecting-IP', wrongCodesPerMinute: 3 });
});
afterAll(() => app.stop());

const guess = (headers: Record<string, string>) =>
  fetch(`http://localhost:${app.port}/matchmake/joinById/ZZZZZ`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: '{"nickname":"x"}',
  });

it('answers a wrong code with a standard status, keeping the detail in the body', async () => {
  const reply = await guess({ 'cf-connecting-ip': '1.1.1.1' });
  expect(reply.status).toBe(404);
  expect(await reply.json()).toMatchObject({ code: 522 });
});

it('limits guesses per visitor, whatever the proxies in between are called', async () => {
  const from = async (visitor: string, n: number) =>
    (await guess({ 'cf-connecting-ip': visitor, 'x-forwarded-for': `forged, 10.0.0.${n}` })).status;
  const tries = [await from('2.2.2.2', 1), await from('2.2.2.2', 2), await from('2.2.2.2', 3), await from('2.2.2.2', 4)];
  expect(tries).toEqual([404, 404, 404, 429]);
  expect(await from('3.3.3.3', 5)).toBe(404);
});
