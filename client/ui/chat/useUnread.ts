import { useCallback, useMemo, useState } from 'react';
import { useUi } from '../context.ts';
import { read, write } from '../hooks.ts';
import { channelOf, unreadCounts } from '../logic/chat.ts';
import type { Channel } from '../logic/chat.ts';

/** What you have read survives a refresh, and which conversation is open survives tab changes. */
export function useUnread() {
  const { state: { chat, you, muted, roomCode } } = useUi();
  const key = `black-market.read.${roomCode}.${you}`;
  const [lastRead, setLastRead] = useState<Record<Channel, number>>(() => {
    try { return JSON.parse(read('sessionStorage', key) ?? '{}') as Record<Channel, number>; } catch { return {}; }
  });
  const [channel, setChannel] = useState<Channel>('public');
  const [drafts, setDrafts] = useState<Record<Channel, string>>({});
  const newest = useMemo(() => {
    const ids: Record<Channel, number> = {};
    for (const m of chat) ids[channelOf(m, you)] = m.id;
    return ids;
  }, [chat, you]);
  const markRead = useCallback((c: Channel) => {
    const id = newest[c];
    if (id === undefined) return;
    setLastRead((all) => {
      if ((all[c] ?? -1) >= id) return all;
      const next = { ...all, [c]: id };
      write('sessionStorage', key, JSON.stringify(next));
      return next;
    });
  }, [newest, key]);
  const counts = useMemo(() => unreadCounts(chat, you, muted, lastRead), [chat, you, muted, lastRead]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { counts, total, channel, setChannel, markRead, drafts, setDrafts };
}
export type Unread = ReturnType<typeof useUnread>;
