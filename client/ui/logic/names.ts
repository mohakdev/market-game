import type { Good, PlayerId } from '@black-market/shared';

export const GOOD_NAMES: Record<Good, string> = {
  tea: 'Tea', cloth: 'Cloth', spice: 'Spice', gems: 'Gems', relics: 'Relics',
};

export const coinsText = (n: number) => `${n} ${n === 1 ? 'coin' : 'coins'}`;
export const itemsText = (n: number) => `${n} ${n === 1 ? 'item' : 'items'}`;

/** "2 Gems, 3 Tea" in the order the goods were packed. */
export function goodsText(items: readonly Good[]): string {
  const counts = new Map<Good, number>();
  for (const g of items) counts.set(g, (counts.get(g) ?? 0) + 1);
  const one: Partial<Record<Good, string>> = { gems: 'Gem', relics: 'Relic' };
  return [...counts].map(([g, n]) => `${n} ${(n === 1 && one[g]) || GOOD_NAMES[g]}`).join(', ') || 'Nothing';
}

export function listText(names: readonly string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** How to write about players from one reader's point of view. */
export interface Who {
  you: PlayerId;
  name: (id: PlayerId) => string;
}

export function whoFrom(you: PlayerId, players: readonly { id: PlayerId; name: string }[]): Who {
  const names = new Map(players.map((p) => [p.id, p.name]));
  return { you, name: (id) => names.get(id) ?? 'Someone' };
}

export const subject = (w: Who, id: PlayerId) => (id === w.you ? 'You' : w.name(id));
export const object = (w: Who, id: PlayerId) => (id === w.you ? 'you' : w.name(id));
export const verb = (w: Who, id: PlayerId, base: string) => (id === w.you ? base : `${base}s`);

/** "your", "Mara's", or "their own" when the owner is also the speaker. */
export function owner(w: Who, id: PlayerId, speaker?: PlayerId): string {
  if (id === speaker) return id === w.you ? 'your own' : 'their own';
  return id === w.you ? 'your' : `${w.name(id)}'s`;
}
