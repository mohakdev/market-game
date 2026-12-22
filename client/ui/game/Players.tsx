import type { GameView, PlayerId, SeatInfo } from '@black-market/shared';
import { useGame, useUi } from '../context.ts';
import { GOOD_NAMES, itemsText } from '../logic/names.ts';
import { publicRecord, recordText, waitingFor } from '../logic/round.ts';
import { Icon, Mark } from '../parts/icons.tsx';
import { Dialog } from '../parts/parts.tsx';

export function seatNote(seat: SeatInfo | undefined): string | null {
  if (!seat) return null;
  if (seat.control === 'bot') return 'Bot';
  if (seat.control === 'standIn') return 'Stand-in bot';
  return seat.connected ? null : 'Away';
}

export function crateNote(view: GameView, id: PlayerId): string {
  if (id === view.officerId) return 'Customs officer';
  if (view.phase === 'market') return 'Merchant';
  if (view.phase === 'pack') return 'Packing';
  const crate = view.players.find((p) => p.id === id)?.crate;
  return crate ? `Declares ${crate.count} ${GOOD_NAMES[crate.declared]}` : 'Sent nothing';
}

/** Other players' coins are only brought up to date at Reveal, so spending never gives a crate away. */
const coinsLag = (view: GameView, id: PlayerId) =>
  id !== view.you && (view.phase === 'pack' || view.phase === 'deals' || view.phase === 'inspection');

export function Players() {
  const { view, openPlayer } = useGame();
  const { state } = useUi();
  const waiting = waitingFor(view);
  return (
    <ul className="players" aria-label="Players">
      {view.players.map((p, i) => {
        const officer = p.id === view.officerId;
        const seat = seatNote(state.seats.find((s) => s.playerId === p.id));
        const status = waiting.includes(p.id) ? 'Deciding' : p.ready ? 'Ready' : '';
        return (
          <li key={p.id}>
            <button className={`player ${officer ? 'officer' : ''} ${p.id === view.you ? 'you' : ''}`} onClick={() => openPlayer(p.id)}>
              <span className="player-mark"><Mark index={i} size={30} />{p.ready && <span className="ready-tick"><Icon name="tick" size={12} /></span>}</span>
              <span className="player-text">
                <span className="player-name">{p.id === view.you ? 'You' : p.name}</span>
                <span className="player-crate">{officer && <Icon name="badge" size={14} />}{crateNote(view, p.id)}</span>
              </span>
              <span className="player-side">
                <span className="player-coins"><b>{p.coins}</b> coins</span>
                <span className="player-status">{[seat, status].filter(Boolean).join(', ')}</span>
              </span>
              <span className="player-short">{officer ? 'Officer' : seat ? (seat === 'Stand-in bot' ? 'Stand-in' : seat) : ''}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function PlayerDialog({ id, onClose, onChat, onDeal }: {
  id: PlayerId; onClose: () => void; onChat: () => void; onDeal: () => void;
}) {
  const { view } = useGame();
  const { client, state } = useUi();
  const index = view.players.findIndex((p) => p.id === id);
  const player = view.players[index]!;
  const you = id === view.you;
  const muted = state.muted.includes(id);
  const seat = seatNote(state.seats.find((s) => s.playerId === id));
  return (
    <Dialog title={player.name} onClose={onClose}>
      <div className="player-dialog">
        <p><Mark index={index} size={40} /><span>{crateNote(view, id)}{player.crate && !you && view.phase !== 'pack' && `. The count of ${itemsText(player.crate.count)} is always true.`}</span></p>
        <dl>
          <dt>Past inspections</dt><dd>{recordText(publicRecord(view, id))}</dd>
          <dt>Coins</dt><dd>{player.coins}{coinsLag(view, id) && ' at the start of this round'}</dd>
          {seat && <><dt>Played by</dt><dd>{seat === 'Away' ? 'Away. A bot takes over soon.' : seat}</dd></>}
        </dl>
        {!you && <div className="stack">
          <button className="main" onClick={onDeal} disabled={view.phase !== 'deals'}>{view.phase === 'deals' ? 'Make a deal' : 'Deals open after packing'}</button>
          <button className="quiet" onClick={onChat}>Chat privately</button>
          <button className="quiet" onClick={() => client.send({ type: 'mute', playerId: id, muted: !muted })}>{muted ? 'Unmute their chat' : 'Mute their chat'}</button>
        </div>}
      </div>
    </Dialog>
  );
}
