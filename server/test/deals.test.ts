import { describe, expect, it } from 'vitest';
import type { DealTerm, PlayerId } from '@black-market/shared';
import { Harness } from './helpers.ts';

/** Three people in the Deals phase, each merchant with one tea. */
function dealing() {
  const { h, ids } = Harness.people();
  h.until('pack');
  const { officer, merchants } = h.roles();
  for (const id of merchants) h.act(id, { type: 'packCrate', items: ['tea'], declared: 'tea' });
  h.until('deals');
  return { h, ids, officer, a: merchants[0]!, b: merchants[1]! };
}
const bribe = (from: PlayerId, amount: number): DealTerm[] =>
  [{ kind: 'coinsIf', from, amount, crateOf: from, condition: 'notInspected' }];
const deal = (h: Harness, id: PlayerId) => h.view(id).deals.at(-1)!;

describe('deals through the host', () => {
  it('takes escrow once when the same offer is accepted twice', () => {
    const { h, officer, a } = dealing();
    const before = h.coins(a);
    expect(h.act(a, { type: 'offerDeal', to: officer, terms: bribe(a, 20) })).toBeNull();
    const { id: dealId, version } = deal(h, officer);
    expect(h.act(officer, { type: 'acceptDeal', dealId, version })).toBeNull();
    expect(h.act(officer, { type: 'acceptDeal', dealId, version })).toMatchObject({ code: 'stale_offer' });
    expect(h.coins(a)).toBe(before - 20);
    expect(h.view(a).escrow).toBe(20);
  });

  it('never promises the same coins to two people who accept together', () => {
    const { h, officer, a, b } = dealing();
    const all = h.coins(a);
    h.act(a, { type: 'offerDeal', to: officer, terms: bribe(a, all) });
    h.act(a, { type: 'offerDeal', to: b, terms: [{ kind: 'coinsNow', from: a, amount: all }] });
    const [one, two] = [deal(h, officer), deal(h, b)];
    const bCoins = h.coins(b);
    h.act(officer, { type: 'acceptDeal', dealId: one.id, version: one.version });
    h.act(b, { type: 'acceptDeal', dealId: two.id, version: two.version });
    expect(h.coins(a)).toBe(0);
    expect(h.coins(b)).toBe(bCoins);
    expect(deal(h, officer).status).toBe('accepted');
    expect(deal(h, b).status).toBe('unavailable');
  });

  it('refuses an accept that crosses with a counter', () => {
    const { h, officer, a } = dealing();
    h.act(a, { type: 'offerDeal', to: officer, terms: bribe(a, 5) });
    const { id: dealId } = deal(h, a);
    h.act(officer, { type: 'counterDeal', dealId, version: 1, terms: bribe(a, 30) });
    expect(h.act(a, { type: 'acceptDeal', dealId, version: 1 })).toMatchObject({ code: 'stale_offer' });
    expect(h.view(a).escrow).toBe(0);
  });

  it('refuses an accept after the deadline', () => {
    const { h, officer, a } = dealing();
    h.act(a, { type: 'offerDeal', to: officer, terms: bribe(a, 5) });
    const { id: dealId, version } = deal(h, officer);
    h.clock.stall(h.last(officer, 'view').phaseEndsAt! - h.clock.time);
    expect(h.act(officer, { type: 'acceptDeal', dealId, version })).toMatchObject({ code: 'wrong_phase' });
    expect(deal(h, a).status).toBe('expired');
    expect(h.view(a).escrow).toBe(0);
  });

  it('keeps escrow through a disconnect, a stand-in and a return', () => {
    const { h, officer, a } = dealing();
    h.act(a, { type: 'offerDeal', to: officer, terms: bribe(a, 20) });
    const { id: dealId, version } = deal(h, officer);
    h.act(officer, { type: 'acceptDeal', dealId, version });
    const coins = h.coins(a);
    h.host.disconnect(a);
    h.clock.advance(21_000);
    expect(h.seatInfo(officer, a)?.control).toBe('standIn');
    h.enter('A', h.token(a));
    expect(h.view(a)).toMatchObject({ escrow: 20, phase: 'deals' });
    expect(h.coins(a)).toBe(coins);
    h.until('reveal');
    // Not inspected, so the bribe is paid. One tea sold for 4.
    expect(h.view(a).escrow).toBe(0);
    expect(h.coins(a)).toBe(coins + 4);
  });

  it('never lets a stand-in answer or make offers', () => {
    const { h, officer, a } = dealing();
    h.say(officer, { type: 'leave' });
    h.act(a, { type: 'offerDeal', to: officer, terms: [{ kind: 'coinsNow', from: a, amount: 30 }] });
    h.clock.advance(20_000);
    expect(deal(h, a)).toMatchObject({ status: 'open', version: 1 });
    expect(h.state.deals).toHaveLength(1);
    expect(h.state.ready).toContain(officer);
  });

  it('has a stand-in officer respect a promise not to look', () => {
    for (let seed = 1; seed <= 15; seed++) {
      const { h } = Harness.people(3, {}, seed);
      h.until('pack');
      const { officer, merchants } = h.roles();
      const a = merchants[0]!;
      for (const id of merchants) h.act(id, { type: 'packCrate', items: ['gems'], declared: 'tea' });
      h.until('deals');
      h.act(a, { type: 'offerDeal', to: officer, terms: [
        { kind: 'coinsNow', from: a, amount: 1 },
        { kind: 'handshake', from: officer, promise: { type: 'wontInspect', crateOf: a } },
      ] });
      const { id: dealId, version } = deal(h, officer);
      expect(h.act(officer, { type: 'acceptDeal', dealId, version })).toBeNull();
      h.say(officer, { type: 'leave' });
      h.until('reveal');
      expect(h.state.opened).not.toContain(a);
    }
  });

  it('cleans written promises', () => {
    const { h, officer, a } = dealing();
    const promise = (text: string): DealTerm[] => [{ kind: 'handshake', from: a, promise: { type: 'freeText', text } }];
    expect(h.act(a, { type: 'offerDeal', to: officer, terms: promise('\u202ehello\u0000there') })).toBeNull();
    expect(deal(h, officer).terms).toEqual(promise('hello there'));
    expect(h.act(a, { type: 'offerDeal', to: officer, terms: promise('\u200b') })).toMatchObject({ code: 'invalid' });
  });
});

describe('deals closing', () => {
  it('gives an unanswered offer five seconds, shows them, and allows no new offers', () => {
    const { h, ids } = Harness.people();
    h.until('pack');
    for (const id of ids) h.act(id, { type: 'packCrate', items: ['tea'], declared: 'tea' });
    h.until('deals');
    const officer = h.state.officerId;
    const [a, b] = ids.filter((id) => id !== officer) as [string, string];
    h.act(officer, { type: 'setReady', ready: true });
    h.act(a, { type: 'offerDeal', to: officer, terms: bribe(a, 5) });
    h.act(b, { type: 'setReady', ready: true });
    h.act(a, { type: 'setReady', ready: true });
    const { phaseEndsAt, serverNow } = h.last(b, 'view');
    expect(phaseEndsAt! - serverNow).toBe(5_000);
    expect(h.act(b, { type: 'offerDeal', to: officer, terms: bribe(b, 5) })?.code).toBe('wrong_phase');
    h.clock.advance(4_500);
    expect(h.phase).toBe('deals');
    const d = h.view(officer).deals.at(-1)!;
    expect(h.act(officer, { type: 'acceptDeal', dealId: d.id, version: d.version })).toBeNull();
    h.clock.advance(600);
    expect(h.phase).toBe('inspection');
  });

  it('refuses a Ready meant for an earlier phase', () => {
    const { h, ids } = Harness.people();
    h.until('pack');
    const late = h.act(ids[1]!, { type: 'setReady', ready: true, during: { round: 1, phase: 'market' } });
    expect(late?.code).toBe('wrong_phase');
    expect(h.state.ready).toEqual([]);
  });

  it('accepts an instant Ready that names the right phase', () => {
    const h = new Harness();
    const [a] = [h.enter('A'), h.enter('B'), h.enter('C')];
    h.say(a, { type: 'startGame' });
    expect(h.act(a, { type: 'setReady', ready: true, during: { round: 1, phase: 'market' } })).toBeNull();
    expect(h.state.ready).toEqual([a]);
  });

  it('slows down a flood of actions', () => {
    const { h, ids } = Harness.people();
    const results = Array.from({ length: 30 }, (_, i) => h.act(ids[0]!, { type: 'setReady', ready: i % 2 === 0 }));
    expect(results.at(-1)?.code).toBe('limit_reached');
    h.clock.advance(1_000);
    expect(h.act(ids[0]!, { type: 'setReady', ready: false })).toBeNull();
  });
});

describe('bots and offers', () => {
  it('ready up at the same moment whether or not they were sent an offer', () => {
    const readyAt = (seed: number, offers: number) => {
      const { h, me, bot } = withBots(seed);
      h.until('pack');
      h.act(me, { type: 'packCrate', items: ['tea'], declared: 'tea' });
      h.until('deals');
      const start = h.clock.time;
      for (let i = 0; i < offers; i++) h.act(me, { type: 'offerDeal', to: bot, terms: [{ kind: 'coinsNow', from: me, amount: 1 }] });
      while (!h.state.ready.includes(bot)) h.clock.advance(50);
      return h.clock.time - start;
    };
    for (let seed = 1; seed < 40; seed += 7) expect(readyAt(seed, 3)).toBe(readyAt(seed, 0));
  });


  function withBots(from = 1) {
    for (let seed = from; ; seed++) {
      const h = new Harness({}, seed);
      const me = h.enter('Me');
      h.say(me, { type: 'addBot' });
      h.say(me, { type: 'addBot' });
      h.say(me, { type: 'startGame' });
      if (h.state.officerId !== me) return { h, me, bot: h.state.officerId };
    }
  }

  it('answers an offer and a renewed one within two seconds, even when ready', () => {
    const { h, me, bot } = withBots();
    h.until('pack');
    h.act(me, { type: 'packCrate', items: ['tea'], declared: 'tea' });
    h.until('deals');
    h.clock.advance(12_000);
    expect(h.state.ready).toContain(bot);
    h.act(me, { type: 'offerDeal', to: bot, terms: [{ kind: 'coinsNow', from: me, amount: 5 }] });
    h.clock.advance(2_000);
    expect(deal(h, me).status).toBe('accepted');
    h.act(me, { type: 'offerDeal', to: bot, terms: [{ kind: 'coinsNow', from: bot, amount: 5 }] });
    h.clock.advance(2_000);
    expect(deal(h, me).status).toBe('rejected');
  });

  it('still answers when the offer comes just before everyone is ready', () => {
    const { h, me, bot } = withBots();
    h.until('pack');
    h.act(me, { type: 'packCrate', items: ['tea'], declared: 'tea' });
    h.until('deals');
    h.clock.advance(12_000);
    h.act(me, { type: 'offerDeal', to: bot, terms: [{ kind: 'coinsNow', from: me, amount: 5 }] });
    h.act(me, { type: 'setReady', ready: true });
    h.until('inspection');
    expect(deal(h, me).status).toBe('accepted');
  });
});
