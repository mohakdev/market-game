import { LIMITS } from '@black-market/shared';
import type { ChatMessage, PlayerId } from '@black-market/shared';

/** A conversation is the public channel or one other player. */
export type Channel = 'public' | PlayerId;

export const channelOf = (m: Pick<ChatMessage, 'from' | 'to'>, you: PlayerId | null): Channel =>
  m.to === null ? 'public' : m.from === you ? m.to : m.from;

export function unreadCounts(
  chat: readonly ChatMessage[], you: PlayerId | null, muted: readonly PlayerId[], lastRead: Record<Channel, number>,
): Record<Channel, number> {
  const counts: Record<Channel, number> = {};
  for (const m of chat) {
    if (m.from === you || muted.includes(m.from)) continue;
    const c = channelOf(m, you);
    if (m.id > (lastRead[c] ?? -1)) counts[c] = (counts[c] ?? 0) + 1;
  }
  return counts;
}

/** Milliseconds until another message is allowed; 0 means send now. */
export function waitToSend(sentAt: readonly number[], now: number): number {
  const recent = sentAt.filter((t) => now - t < LIMITS.chatWindowMs);
  return recent.length < LIMITS.chatBurst ? 0 : recent.at(-LIMITS.chatBurst)! + LIMITS.chatWindowMs - now;
}
