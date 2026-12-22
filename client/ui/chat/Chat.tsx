import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { LIMITS } from '@black-market/shared';
import type { PlayerId } from '@black-market/shared';
import { useUi } from '../context.ts';
import { channelOf, waitToSend } from '../logic/chat.ts';
import { object } from '../logic/names.ts';
import type { Who } from '../logic/names.ts';
import { Icon, Mark } from '../parts/icons.tsx';
import type { Unread } from './useUnread.ts';

/** Shared by every chat panel, so switching panels cannot dodge the limit warning. */
const sentAt: number[] = [];

export function Chat({ unread, who, players, visible, marks = false }: {
  unread: Unread; who: Who; players: PlayerId[]; visible: boolean;
  /** Shapes exist only once the game has fixed the seat order. */
  marks?: boolean;
}) {
  const { client, state } = useUi();
  const { channel, setChannel, markRead, counts, drafts, setDrafts } = unread;
  const [warning, setWarning] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const others = players.filter((id) => id !== who.you);
  const isPublic = channel === 'public';
  const text = drafts[channel] ?? '';
  const isMuted = !isPublic && state.muted.includes(channel);
  const messages = state.chat.filter((m) => channelOf(m, who.you) === channel && !state.muted.includes(m.from));

  useEffect(() => { if (!isPublic && !players.includes(channel)) setChannel('public'); }, [isPublic, players, channel, setChannel]);
  useEffect(() => { if (visible) markRead(channel); }, [visible, channel, markRead, messages.length]);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [messages.length, channel, visible]);

  const setText = (value: string) => { setWarning(null); setDrafts((d) => ({ ...d, [channel]: value })); };
  const send = (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    if (state.connection !== 'online') return setWarning('You are offline. Your message is kept here.');
    const wait = waitToSend(sentAt, Date.now());
    if (wait > 0) return setWarning(`Too many messages. Try again in ${Math.ceil(wait / 1000)}s.`);
    sentAt.push(Date.now());
    client.send({ type: 'chat', to: isPublic ? null : channel, text: body });
    setText('');
  };

  return (
    <div className={`chat ${isPublic ? 'public' : 'private'}`}>
      <div className="chat-channels" role="tablist" aria-label="Conversations">
        {(['public', ...others] as const).map((c) => (
          <button key={c} role="tab" aria-selected={c === channel} onClick={() => { setWarning(null); setChannel(c); }}>
            {c === 'public' ? <span>Everyone</span> : <>{marks && <Mark index={players.indexOf(c)} size={18} />}<span>{who.name(c)}</span></>}
            {(counts[c] ?? 0) > 0 && <b className="count" aria-label={`${counts[c]} unread`}>{counts[c]}</b>}
          </button>
        ))}
      </div>
      <div className="chat-paper">
        <p className="chat-who">
          <Icon name="eye" size={16} />
          <span>{isPublic ? 'Everyone at the table sees this' : `Private: only you and ${who.name(channel)}`}</span>
          {!isPublic && (
            <button className="text-button" onClick={() => client.send({ type: 'mute', playerId: channel, muted: !isMuted })}>{isMuted ? 'Unmute' : 'Mute'}</button>
          )}
        </p>
        <div className="chat-list" ref={listRef} role="log" aria-label={isPublic ? 'Public chat' : `Private chat with ${who.name(channel)}`} tabIndex={0}>
          {isMuted && <p className="chat-empty">{who.name(channel)} is muted. Their public and private messages are hidden from you.</p>}
          {!isMuted && messages.length === 0 && (
            <p className="chat-empty">{isPublic ? 'Nobody has said anything yet. Everyone can read what you write here, the officer included.' : `Nothing said yet. ${who.name(channel)} is the only one who will read this.`}</p>
          )}
          {messages.map((m, i) => (
            <p key={m.id} className={`message ${m.from === who.you ? 'mine' : ''}`}>
              {m.from !== messages[i - 1]?.from && (
                <span className="message-from">{marks && <Mark index={players.indexOf(m.from)} size={16} />}{m.from === who.you ? 'You' : who.name(m.from)}</span>
              )}
              <span className="message-text">{m.text}</span>
            </p>
          ))}
        </div>
        <form className="composer" onSubmit={send}>
          <input value={text} maxLength={LIMITS.chatLength} onChange={(e) => setText(e.target.value)} enterKeyHint="send"
            autoComplete="off" aria-label={isPublic ? 'Message everyone' : `Private message to ${who.name(channel)}`}
            placeholder={isPublic ? 'Message everyone' : `Only ${object(who, channel)} will see this`} />
          <button disabled={!text.trim()}>{isPublic ? 'Send to all' : 'Send privately'}</button>
          <p className={`composer-note ${warning ? 'warn' : ''}`} role={warning ? 'alert' : undefined}>
            {warning ?? (text.length > LIMITS.chatLength - 60 ? `${LIMITS.chatLength - text.length} characters left` : '')}
          </p>
        </form>
      </div>
    </div>
  );
}
