/**
 * Three real browsers and a bot play a full game against the real server, over real sockets.
 * Usage: npm run build && npm run e2e -- [screenshot folder]
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import type { Page } from 'playwright';

const PORT = 2599;
const URL = `http://localhost:${PORT}`;
const shots = process.argv[2] ?? null;
if (shots) mkdirSync(shots, { recursive: true });

const server = spawn(process.execPath, ['server/src/main.ts'], {
  env: { ...process.env, PORT: String(PORT), TIME_SCALE: process.env.TIME_SCALE ?? '0.09' }, stdio: ['ignore', 'inherit', 'inherit'],
});
const problems: string[] = [];
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

interface Person { name: string; page: Page; phases: Set<string>; roles: Set<string>; frames: string[] }

async function main() {
  for (let i = 0; ; i++) {
    if (await fetch(`${URL}/api/health`).then((r) => r.ok, () => false)) break;
    if (i > 50) throw new Error('server did not start');
    await new Promise((r) => setTimeout(r, 200));
  }
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--mute-audio'] });
  const people: Person[] = [];
  const open = async (name: string, width: number, height: number, phone = false) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: phone, isMobile: phone });
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    const person: Person = { name, page, phases: new Set(), roles: new Set(), frames: [] };
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(`${name} console: ${m.text()}`); });
    page.on('pageerror', (e) => problems.push(`${name} page error: ${e.message}`));
    page.on('websocket', (ws) => ws.on('framereceived', (f) => person.frames.push(Buffer.from(f.payload as Buffer).toString('latin1'))));
    people.push(person);
    return person;
  };
  const snap = (p: Person, label: string) => shots && p.page.screenshot({ path: `${shots}/${label}-${p.name}.png` });
  const join = async (p: Person, link: string) => {
    await p.page.goto(link);
    await p.page.getByLabel('Your nickname').fill(p.name);
    await p.page.getByRole('button', { name: /^Join room/ }).click();
    await p.page.getByLabel('Invite link').waitFor();
  };

  const ana = await open('Ana', 1280, 800);
  const ben = await open('Ben', 844, 390, true);
  const cleo = await open('Cleo', 390, 844, true);

  await ana.page.goto(URL);
  await ana.page.getByLabel('Your nickname').fill('Ana');
  await snap(ana, '0-home');
  await ana.page.getByRole('button', { name: 'Create a room' }).click();
  const link = await ana.page.getByLabel('Invite link').inputValue();
  check(/\/r\/[A-Z]{5}$/.test(link), `room link ${link}`);
  await join(ben, link);
  await join(cleo, link);
  await ana.page.getByRole('button', { name: 'Add a bot' }).first().click();
  await ana.page.getByText('Cleo').first().waitFor();
  await snap(ana, '1-lobby'); await snap(cleo, '1-lobby');
  await ana.page.getByRole('button', { name: 'Start the game' }).click();

  const secret = 'PSST-relics-for-Ben-only';
  let refreshed = false;
  let chatted = false;
  let dealt = false;
  const started = Date.now();
  const click = (page: Page, name: string | RegExp) =>
    page.getByRole('button', { name }).first().click({ timeout: 700 }).then(() => true, () => false);

  while (Date.now() - started < 240_000) {
    const done = await Promise.all(people.map(async (p) => {
      const { page } = p;
      if (await page.getByText('Final coins').count()) return true;
      const phase = (await page.locator('.game').getAttribute('data-phase', { timeout: 700 }).catch(() => null)) ?? '';
      const fresh = !p.phases.has(phase);
      if (phase) p.phases.add(phase);
      if (fresh && phase) { await page.waitForTimeout(500); await snap(p, `2-${phase}`); }
      if (phase === 'pack' && await page.locator('.slot-empty').count() === 5) {
        for (let i = 0; i < 2; i++) await click(page, /^Add (Gems|Relics)/);
        for (let i = 0; i < 3; i++) await click(page, /^Add Tea/);
        await page.getByText('Tea', { exact: true }).last().click({ timeout: 500 }).catch(() => {});
        await snap(p, '3-packed');
      }
      if (phase === 'deals') {
        if (await click(page, 'Accept')) dealt = true;
        if (p === ana && !chatted) {
          chatted = true;
          await page.getByRole('tab', { name: /^Ben/ }).click();
          await page.getByRole('textbox').last().fill(secret);
          await click(page, 'Send privately');
          await snap(p, '4-private');
        }
        // Everyone tries to buy the officer once, or answers what they were sent.
        const target = page.getByRole('button', { name: /Customs officer$/ }).last();
        if (await target.count()) {
          await target.click({ timeout: 700 }).catch(() => {});
          await click(page, 'Pay the officer if your crate stays shut');
          await snap(p, '4-builder');
          if (!await click(page, /^Send offer/)) await click(page, 'Cancel');
        }
      }
      if (phase === 'inspection') {
        const crate = page.getByRole('radio').first();
        if (await crate.count()) {
          p.roles.add('officer');
          await crate.check({ timeout: 700, force: true }).catch(() => {});
          if (await click(page, /^Open .*crate$/)) { await page.waitForTimeout(2_000); await snap(p, '5-opened'); }
        }
      }
      if (phase !== 'pack' && phase !== 'deals') await click(page, /^(Ready|Finish inspection|See the final)/);
      if (phase === 'deals' && Date.now() % 5 === 0) await click(page, /^Done dealing/);
      return false;
    }));
    if (!refreshed && dealt) {
      refreshed = true;
      const before = await cleo.page.locator('header').first().innerText();
      await cleo.page.reload();
      await cleo.page.locator('header').first().waitFor();
      await cleo.page.waitForTimeout(1_000);
      check(!(await cleo.page.getByLabel('Your nickname').count()), `Cleo got her seat back after a refresh (was "${before.replace(/\s+/g, ' ')}")`);
    }
    if (done.every(Boolean)) break;
  }
  for (const p of people) {
    check(await p.page.getByText('Final coins').count() > 0, `${p.name} reached the end screen, saw: ${[...p.phases].join(', ')}`);
    await snap(p, '9-end');
    const sideways = await p.page.evaluate<boolean>('document.documentElement.scrollWidth > innerWidth');
    check(!sideways, `${p.name} has no sideways scroll`);
  }
  check(dealt, 'at least one deal was accepted');
  check(refreshed, 'a refresh happened mid-game');
  check(ben.frames.some((f) => f.includes(secret)), 'Ben received the private message');
  check(!cleo.frames.some((f) => f.includes(secret)), 'Cleo never received the private message');
  await ana.page.getByRole('button', { name: 'Play again' }).click();
  await cleo.page.getByLabel('Invite link').waitFor().then(() => check(true, 'play again returns everyone to the lobby'), () => check(false, 'play again'));
  await browser.close();
}

await main().catch((e) => problems.push(String(e))).finally(() => server.kill('SIGTERM'));
console.log(problems.length ? `\n${problems.length} problem(s):\n${[...new Set(problems)].join('\n')}` : '\nAll good.');
process.exit(problems.length ? 1 : 0);
