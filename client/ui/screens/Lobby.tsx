import { useRef, useState } from 'react';
import { BALANCE } from '@black-market/shared';
import { Chat } from '../chat/Chat.tsx';
import { useUnread } from '../chat/useUnread.ts';
import { useUi } from '../context.ts';
import { useWide } from '../hooks.ts';
import { Dialog } from '../parts/parts.tsx';
import { HowToPlay } from '../parts/HowToPlay.tsx';
import { SceneSlot } from '../parts/SceneSlot.tsx';
import { whoFrom } from '../logic/names.ts';

export function Lobby() {
  const { client, state, toast } = useUi();
  const { seats, hostId, you, roomCode } = state;
  const [open, setOpen] = useState<'help' | 'chat' | null>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const wide = useWide();
  const chat = useUnread();
  const host = hostId === you;
  const hostName = seats.find((s) => s.playerId === hostId)?.name ?? 'the host';
  const missing = BALANCE.minPlayers - seats.length;
  const link = `${location.origin}/r/${roomCode}`;
  const who = whoFrom(you ?? '', seats.map((s) => ({ id: s.playerId, name: s.name })));
  const rounds = BALANCE.rounds[Math.max(seats.length, BALANCE.minPlayers)];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast('Link copied');
    } catch {
      linkRef.current?.select();
      toast('Copy the selected link to share it.');
    }
  };
  const share = () => { navigator.share({ title: 'Black Market', text: 'Join my game of Black Market', url: link }).catch(() => {}); };

  return (
    <main className="lobby">
      <SceneSlot className="lobby-scene" />
      <div className="lobby-main">
        <header className="lobby-head">
          <div>
            <h1>Room {roomCode}</h1>
            <p>Send friends the link. They pick a nickname and join.</p>
          </div>
          <button className="text-button" onClick={() => client.leave()}>Leave</button>
        </header>
        <div className="share-row">
          <input ref={linkRef} readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()} />
          <button className="quiet" onClick={() => void copy()}>Copy link</button>
          {'share' in navigator && <button className="quiet" onClick={share}>Share</button>}
        </div>
        <section className="sheet public">
          <h2>Crew, {seats.length} of {BALANCE.maxPlayers}</h2>
          <ul className="seats">
            {seats.map((s) => (
              <li key={s.playerId}>
                <span className="seat-name">{s.name}</span>
                <span className="seat-tags">
                  {[s.playerId === you && 'You', s.playerId === hostId && 'Host', s.control === 'bot' && 'Bot', !s.connected && s.control !== 'bot' && 'Away'].filter(Boolean).join(', ')}
                </span>
                {host && s.playerId !== you && (
                  <button className="text-button" onClick={() => client.send({ type: 'removeSeat', playerId: s.playerId })} aria-label={`Remove ${s.name}`}>Remove</button>
                )}
              </li>
            ))}
            {host && seats.length < BALANCE.maxPlayers && (
              <li className="empty-seat"><button className="quiet" onClick={() => client.send({ type: 'addBot' })}>Add a bot</button></li>
            )}
          </ul>
          <p className="small">{missing > 0 ? 'You need at least 3 players. Bots count.' : `${seats.length} players means ${rounds} rounds. Seats are shuffled at the start, then everyone gets a colour and a shape.`}</p>
        </section>
        <div className="lobby-links">
          <button className="text-button" onClick={() => setOpen('help')}>How to play</button>
          {!wide && <button className="text-button" onClick={() => setOpen('chat')}>Chat{chat.total > 0 ? ` (${chat.total} new)` : ''}</button>}
        </div>
        <div className="lobby-start">
          {host
            ? <button className="main" disabled={missing > 0} onClick={() => client.send({ type: 'startGame' })}>
                {missing > 0 ? `Need ${missing} more ${missing === 1 ? 'player' : 'players'}` : 'Start the game'}
              </button>
            : <p role="status">Waiting for {hostName} to start the game.</p>}
        </div>
      </div>
      {wide && <aside className="lobby-chat"><Chat unread={chat} who={who} players={seats.map((s) => s.playerId)} visible /></aside>}
      {open === 'help' && <Dialog title="How to play" onClose={() => setOpen(null)}><HowToPlay /></Dialog>}
      {open === 'chat' && <Dialog title="Chat" onClose={() => setOpen(null)}><Chat unread={chat} who={who} players={seats.map((s) => s.playerId)} visible /></Dialog>}
    </main>
  );
}
