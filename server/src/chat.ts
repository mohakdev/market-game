import { LIMITS } from '@black-market/shared';
import type { ChatMessage, PlayerId } from '@black-market/shared';
import { cleanText } from './text.ts';

const HISTORY = 100;

interface Inbox {
  messages: ChatMessage[];
  nextId: number;
  muted: Set<PlayerId>;
  sentAt: number[];
}

export interface Delivery {
  to: PlayerId;
  message: ChatMessage;
}

/**
 * Every player has a separate inbox holding only what they may read. Ids are numbered per
 * inbox: a shared counter would show gaps whenever two other people chat in private.
 */
export class Chat {
  private inboxes = new Map<PlayerId, Inbox>();

  join(id: PlayerId) {
    if (!this.inboxes.has(id)) this.inboxes.set(id, { messages: [], nextId: 1, muted: new Set(), sentAt: [] });
  }

  leave(id: PlayerId) {
    this.inboxes.delete(id);
    for (const box of this.inboxes.values()) box.muted.delete(id);
  }

  post(from: PlayerId, to: PlayerId | null, raw: string, now: number): { deliveries: Delivery[] } | { problem: string } {
    const sender = this.inboxes.get(from)!;
    if (to !== null && (to === from || !this.inboxes.has(to))) return { problem: 'Pick another player to message.' };
    const text = cleanText(raw);
    if (text === '') return { problem: 'That message is empty.' };

    sender.sentAt = sender.sentAt.filter((t) => now - t < LIMITS.chatWindowMs);
    if (sender.sentAt.length >= LIMITS.chatBurst) return { problem: 'You are sending messages too quickly. Wait a moment.' };
    sender.sentAt.push(now);

    const readers = to === null ? [...this.inboxes.keys()] : [from, to];
    const deliveries: Delivery[] = [];
    for (const id of readers) {
      const box = this.inboxes.get(id)!;
      // The sender is never told that someone muted them.
      if (box.muted.has(from)) continue;
      const message: ChatMessage = { id: box.nextId++, from, to, text, sentAt: now };
      box.messages.push(message);
      if (box.messages.length > HISTORY) box.messages.shift();
      deliveries.push({ to: id, message });
    }
    return { deliveries };
  }

  setMuted(id: PlayerId, target: PlayerId, muted: boolean): boolean {
    if (target === id || !this.inboxes.has(target)) return false;
    const set = this.inboxes.get(id)!.muted;
    if (muted) set.add(target);
    else set.delete(target);
    return true;
  }

  historyFor(id: PlayerId): { messages: ChatMessage[]; muted: PlayerId[] } {
    const box = this.inboxes.get(id)!;
    return { messages: box.messages.filter((m) => !box.muted.has(m.from)), muted: [...box.muted] };
  }
}
