import { describe, expect, it } from 'vitest';
import { makeRng } from '@black-market/rules';
import type { DealTerm, GameState, Good, PlayerId, ServerMessage } from '@black-market/shared';
import { Harness } from './helpers.ts';

const GOODS: Good[] = ['tea', 'cloth', 'spice', 'gems', 'relics'];

/** Everything in one message that this player must not know, judged against the server's own state. */
function leaks(to: PlayerId, message: ServerMessage, state: GameState | null, secrets: Map<string, PlayerId[]>, over: boolean): string[] {
  const found: string[] = [];
  const text = JSON.stringify(message);
  if (/stockLeft|bankIssued|visibleTo|"seed"/.test(text)) found.push('server-only field');
  for (const [secret, allowed] of secrets) {
    const revealed = over && !secret.startsWith('chat') && !secret.startsWith('secret-token');
    if (text.includes(secret) && !allowed.includes(to) && !revealed) found.push(secret);
  }
  if (message.type !== 'view' || over || !state) return found;
  const { view } = message;
  for (const p of view.players) {
    if (p.id === to) continue;
    const real = state.players.find((x) => x.id === p.id)!;
    const settled = ['market', 'reveal'].includes(view.phase);
    if (p.coins !== (settled ? real.coins : real.publicCoins)) found.push(`coins of ${p.id}`);
    if (p.crate && ['market', 'pack'].includes(view.phase)) found.push(`packing of ${p.id}`);
    if (p.crate?.items && !state.opened.includes(p.id)) found.push(`crate of ${p.id}`);
  }
  for (const d of view.deals) if (!d.parties.includes(to)) found.push(`deal ${d.id}`);
  view.log.forEach((e, i) => {
    if (e.seq !== i) found.push('log gap');
    if (e.type === 'crateTruth') found.push('crate truth');
    if (e.type === 'goodsSold' && e.merchantId !== to) found.push('sales');
    if ('dealId' in e && !e.dealId.split('~').includes(to)) found.push(`log of ${e.dealId}`);
  });
  return found;
}

describe('hidden information', () => {
  it.each([[3, 11], [4, 12], [5, 13], [6, 14]])('never reaches the wrong player (%i players)', (count, seed) => {
    const rng = makeRng(seed);
    const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)]!;
    const { h, ids } = Harness.people(count, {}, seed);
    const secrets = new Map<string, PlayerId[]>(ids.map((id) => [h.token(id), [id]]));
    let n = 0;
    let checked = 0;
    let privateDeals = 0;
    const found: string[] = [];
    h.onSend = (to, message) => {
      checked++;
      for (const what of leaks(to, message, h.state, secrets, h.phase === 'finished')) found.push(`${what} in ${message.type} to ${to}`);
    };

    while (h.phase !== 'finished') {
      const id = pick(ids);
      const other = pick(ids.filter((x) => x !== id));
      const { officer } = h.roles();
      if (h.phase === 'pack' && id !== officer) {
        h.act(id, { type: 'packCrate', items: Array.from({ length: 1 + Math.floor(rng() * 5) }, () => pick(GOODS)), declared: 'tea' });
      } else if (h.phase === 'deals') {
        const waiting = h.view(id).deals.filter((d) => d.status === 'open' && d.offeredBy !== id)[0];
        const secret = `promise#${++n}#`;
        const terms: DealTerm[] = [
          { kind: 'coinsNow', from: id, amount: 1 },
          { kind: 'handshake', from: id, promise: { type: 'freeText', text: secret } },
        ];
        if (h.state.crates[other]) terms.push({ kind: 'handshake', from: id, promise: { type: 'crateHonest', crateOf: other } });
        if (waiting && rng() < 0.6) {
          h.act(id, { type: rng() < 0.8 ? 'acceptDeal' : 'rejectDeal', dealId: waiting.id, version: waiting.version });
        } else if (waiting) {
          secrets.set(secret, waiting.parties);
          h.act(id, { type: 'counterDeal', dealId: waiting.id, version: waiting.version, terms: terms.slice(0, 2) });
        } else {
          secrets.set(secret, [id, other]);
          privateDeals++;
          h.act(id, { type: 'offerDeal', to: other, terms });
        }
      } else if (h.phase === 'inspection' && rng() < 0.3) {
        h.act(officer, { type: 'inspectCrate', crateOf: other });
      }
      if (rng() < 0.3) {
        const secret = `chat#${++n}#`;
        secrets.set(secret, [id, other]);
        h.say(id, { type: 'chat', to: other, text: secret });
      }
      if (rng() < 0.05) {
        h.host.disconnect(id);
        h.clock.advance(rng() < 0.5 ? 1_000 : 21_000);
        h.enter('back', h.token(id));
      }
      h.clock.advance(Math.floor(rng() * 1_500));
      expect(found).toEqual([]);
    }
    expect(h.errors).toEqual([]);
    expect(checked).toBeGreaterThan(500);
    expect(privateDeals).toBeGreaterThan(5);
    // The end screen shows every promise that was made, to everyone.
    expect(h.view(ids[0]!).deals.length).toBe(h.state.deals.length);
  }, 30_000);

  it('sends bystanders nothing when others pack, haggle or whisper', () => {
    const { h } = Harness.people(4);
    h.until('pack');
    const { officer, merchants } = h.roles();
    const [a, b, c] = merchants as [string, string, string];
    const quiet = (run: () => void, bystanders: string[]) => {
      const before = h.sent.length;
      run();
      expect(h.sent.slice(before).filter((s) => bystanders.includes(s.to))).toEqual([]);
    };
    quiet(() => h.act(a, { type: 'packCrate', items: ['relics'], declared: 'tea' }), [b, c, officer]);
    h.until('deals');
    quiet(() => h.act(a, { type: 'offerDeal', to: b, terms: [{ kind: 'coinsNow', from: a, amount: 1 }] }), [c, officer]);
    const deal = h.view(b).deals[0]!;
    quiet(() => h.act(b, { type: 'rejectDeal', dealId: deal.id, version: deal.version }), [c, officer]);
    quiet(() => h.say(a, { type: 'chat', to: b, text: 'hush' }), [c, officer]);
  });
});

it('the leak check itself notices a leak', () => {
  const { h, ids } = Harness.people();
  h.until('pack');
  const { officer, merchants } = h.roles();
  const id = merchants[0]!;
  h.act(id, { type: 'packCrate', items: ['gems'], declared: 'tea' });
  h.until('deals');
  const forged = structuredClone(h.last(officer, 'view'));
  forged.view.players.find((p) => p.id === id)!.crate!.items = ['gems'];
  expect(leaks(officer, forged, h.state, new Map(), false)).toEqual([`crate of ${id}`]);
  expect(leaks(ids[0]!, h.last(ids[0]!, 'seated'), h.state, new Map([[h.token(ids[0]!), [ids[1]!]]]), false)).toHaveLength(1);
});
