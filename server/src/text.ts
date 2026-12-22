import { LIMITS } from '@black-market/shared';

// Letters that are easy to read aloud and never spell words.
export const CODE_LETTERS = 'BCDFGHJKMNPQRSTVWXZ';
export const CODE_LENGTH = 4;

/** Characters that take up space (or none) without showing anything. */
const BLANK = /[\s\p{Cf}\p{M}\u115f\u1160\u2800\u3164\uffa0]/gu;

/**
 * Makes text safe to show as plain text: no control characters, no direction overrides,
 * no towers of combining marks. Returns '' when nothing visible is left.
 */
export function cleanText(raw: string): string {
  const text = raw
    // Halves of broken characters.
    .replace(/\p{Cs}/gu, '')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
    // Joiners stay, because emoji and some scripts need them.
    .replace(/(?![\u200c\u200d])\p{Cf}/gu, '')
    .replace(/(\p{M}{4})\p{M}+/gu, '$1')
    .trim();
  return text.replace(BLANK, '') === '' ? '' : text;
}

/** Cuts to a length in UTF-16 units without splitting a character. */
function fit(text: string, max: number): string {
  let out = '';
  for (const char of text) {
    if (out.length + char.length > max) break;
    out += char;
  }
  return out.trim();
}

/** A readable nickname that nobody else in the room has. */
export function uniqueName(wanted: string, taken: readonly string[]): string {
  const base = cleanText(wanted.replace(/\p{Cf}/gu, '')).replace(/\s+/g, ' ') || 'Smuggler';
  const key = (name: string) => name.normalize('NFKC').toLowerCase();
  const used = new Set(taken.map(key));
  if (!used.has(key(base))) return base;
  for (let n = 2; ; n++) {
    const name = `${fit(base, LIMITS.nicknameLength - ` ${n}`.length)} ${n}`;
    if (!used.has(key(name))) return name;
  }
}
