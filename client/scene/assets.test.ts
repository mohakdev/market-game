import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ART } from './assets/art.ts';

it('ASSETS.md lists every asset with its current size and anchor', () => {
  const doc = readFileSync(new URL('./ASSETS.md', import.meta.url), 'utf8');
  for (const [name, { w, h, ax, ay }] of Object.entries(ART)) {
    const n = (v: number) => String(Math.round(v * 10) / 10);
    expect(doc).toContain(`| \`${name}\` | ${n(w)} x ${n(h)} | ${n(ax)}, ${n(ay)} |`);
  }
});
