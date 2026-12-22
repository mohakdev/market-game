import { describe, expect, it } from 'vitest';
import { LIMITS } from '@black-market/shared';
import { cleanText } from '../src/text.ts';
import { Harness } from './helpers.ts';

function room() {
  const h = new Harness();
  const ids = [h.enter('A'), h.enter('B'), h.enter('C')] as [string, string, string];
  h.sent = [];
  return { h, a: ids[0], b: ids[1], c: ids[2] };
}
const texts = (h: Harness, id: string) => h.of(id, 'chat').map((m) => m.message.text);

describe('chat', () => {
  it('sends public chat to all and private chat to two', () => {
    const { h, a, b, c } = room();
    h.say(a, { type: 'chat', to: b, text: 'psst' });
    // Nothing at all may reach the third player, not even an empty update.
    expect(h.sent.filter((s) => s.to === c)).toEqual([]);
    h.say(a, { type: 'chat', to: null, text: 'hi all' });
    expect(texts(h, a)).toEqual(['psst', 'hi all']);
    expect(texts(h, b)).toEqual(['psst', 'hi all']);
    expect(texts(h, c)).toEqual(['hi all']);
    // A gap in the ids would reveal the private message.
    expect(h.last(c, 'chat').message.id).toBe(1);
  });

  it('cleans text and rejects blank messages', () => {
    const { h, a, b } = room();
    h.say(a, { type: 'chat', to: null, text: ' \u202eabc\u0000\nd ' });
    h.say(a, { type: 'chat', to: null, text: '\u200b\u3164' });
    expect(texts(h, b)).toEqual(['abc d']);
    expect(h.last(a, 'notice').message).toContain('empty');
    expect(cleanText('👩‍🚀 <b>é</b>')).toBe('👩‍🚀 <b>é</b>');
    expect(cleanText(`z${'\u0301'.repeat(50)}`)).toHaveLength(5);
    h.host.receive(a, { type: 'chat', to: null, text: 'x'.repeat(LIMITS.chatLength + 1) });
    expect(texts(h, b)).toHaveLength(1);
  });

  it('limits the rate across public and private chat', () => {
    const { h, a, b } = room();
    for (let i = 0; i < 8; i++) h.say(a, { type: 'chat', to: i % 2 ? b : null, text: `${i}` });
    expect(texts(h, b)).toHaveLength(LIMITS.chatBurst);
    expect(h.of(a, 'notice')).toHaveLength(3);
    h.clock.advance(LIMITS.chatWindowMs);
    h.say(a, { type: 'chat', to: null, text: 'again' });
    expect(texts(h, b).at(-1)).toBe('again');
  });

  it('mutes on the server without telling anyone', () => {
    const { h, a, b, c } = room();
    h.say(a, { type: 'chat', to: null, text: 'before' });
    h.sent = [];
    h.say(b, { type: 'mute', playerId: a, muted: true });
    expect(h.sent.map((s) => s.to)).toEqual([b]);
    expect(h.last(b, 'chatHistory')).toMatchObject({ messages: [], muted: [a] });
    h.say(a, { type: 'chat', to: null, text: 'public' });
    h.say(a, { type: 'chat', to: b, text: 'private' });
    expect(texts(h, b)).toEqual([]);
    expect(texts(h, a)).toEqual(['public', 'private']);
    expect(texts(h, c)).toEqual(['public']);
    h.say(b, { type: 'mute', playerId: a, muted: false });
    expect(h.last(b, 'chatHistory')).toMatchObject({ messages: [{ text: 'before' }], muted: [] });
  });

  it('restores the right history after a refresh', () => {
    const { h, a, b, c } = room();
    h.say(a, { type: 'chat', to: b, text: 'secret' });
    h.say(a, { type: 'chat', to: null, text: 'open' });
    h.say(b, { type: 'chat', to: null, text: 'noise' });
    h.enter('C', 'x'.repeat(16)); // an unknown token is just a new person
    h.say(b, { type: 'mute', playerId: c, muted: true });
    const token = 'secret-token-0000000';
    for (const [id, n] of [[b, 2], [c, 3]] as const) {
      h.host.disconnect(id);
      h.enter('x', `${token}${n}`);
    }
    expect(h.last(b, 'chatHistory')).toMatchObject({ messages: [{ text: 'secret' }, { text: 'open' }, { text: 'noise' }], muted: [c] });
    expect(h.last(c, 'chatHistory').messages.map((m) => m.text)).toEqual(['open', 'noise']);
  });

  it('refuses unknown recipients and self', () => {
    const { h, a } = room();
    h.say(a, { type: 'chat', to: 'p99', text: 'x' });
    h.say(a, { type: 'chat', to: a, text: 'x' });
    h.say(a, { type: 'mute', playerId: a, muted: true });
    expect(h.of(a, 'notice')).toHaveLength(3);
  });
});
