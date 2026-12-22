import { expect, it } from 'vitest';
import { RateLimit, visitorIp } from '../src/gate.ts';

it('trusts only addresses added by our own proxies', () => {
  expect(visitorIp('10.0.0.1', '1.1.1.1', 0)).toBe('10.0.0.1');
  expect(visitorIp('10.0.0.1', 'forged, 2.2.2.2', 1)).toBe('2.2.2.2');
  expect(visitorIp('10.0.0.1', 'forged, 2.2.2.2, 10.0.0.9', 2)).toBe('2.2.2.2');
  expect(visitorIp('::ffff:9.9.9.9', undefined, 1)).toBe('9.9.9.9');
  expect(visitorIp('2001:db8:0:1::5', undefined, 0)).toBe(visitorIp('2001:db8:0:1:9:8:7:6', undefined, 0));
});

it('limits each visitor separately and resets', () => {
  const limit = new RateLimit(2, 1_000);
  expect([1, 2, 3].map(() => limit.allow('a', 0))).toEqual([true, true, false]);
  expect(limit.allow('b', 0)).toBe(true);
  expect(limit.allow('a', 1_000)).toBe(true);
});
