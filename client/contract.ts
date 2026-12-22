/** The seams between the UI, the scene and the network. Owned by the lead. */
import type {
  ActionError, ChatMessage, ClientMessage, GameAction, GameView, PlayerId, SeatInfo,
} from '@black-market/shared';

// ------------------------------------------------------------ network <-> UI

export interface ClientState {
  connection: 'idle' | 'connecting' | 'online' | 'reconnecting' | 'closed';
  /** Why the connection ended or a join failed, in words for the player. */
  problem: string | null;
  roomCode: string | null;
  you: PlayerId | null;
  hostId: PlayerId | null;
  seats: SeatInfo[];
  started: boolean;
  view: GameView | null;
  /** When the phase ends, already converted to this device's clock (Date.now() scale). Null = no timer. */
  phaseEndsAt: number | null;
  /** Public chat plus your private chats, oldest first. */
  chat: ChatMessage[];
  muted: PlayerId[];
  /** Short server notices, newest last. */
  notices: { id: number; text: string }[];
}

/** Immutable snapshots, so it plugs straight into React's useSyncExternalStore. */
export interface GameClient {
  getState(): ClientState;
  subscribe(listener: () => void): () => void;
  /**
   * Both resolve once seated. On failure they reject with an Error whose message can be shown to the
   * player, and `problem` is set. On load, a saved seat is reclaimed automatically ('connecting').
   */
  createRoom(nickname: string): Promise<void>;
  joinRoom(code: string, nickname: string): Promise<void>;
  /** Resolves with null on success, or the server's reason for refusing. */
  act(action: GameAction): Promise<ActionError | null>;
  send(message: Exclude<ClientMessage, { type: 'action' }>): void;
  leave(): void;
}

// ------------------------------------------------------------ UI <-> scene

/** Player colours and shapes, in seat order. Always show the shape or name too: never colour alone. */
export const PLAYER_STYLES = [
  { color: '#ff7a59', shape: 'circle', symbol: '●' },
  { color: '#4cc9f0', shape: 'square', symbol: '■' },
  { color: '#ffd166', shape: 'triangle', symbol: '▲' },
  { color: '#b892ff', shape: 'diamond', symbol: '◆' },
  { color: '#6ddf8a', shape: 'star', symbol: '★' },
  { color: '#ff8fc7', shape: 'hexagon', symbol: '⬢' },
] as const;

/** Style for a player: their index in `view.players`, which never changes during a game. */
export const playerStyle = (index: number) => PLAYER_STYLES[index % PLAYER_STYLES.length]!;

export interface SceneOptions {
  /** Honour the player's reduced-motion setting. */
  reducedMotion: boolean;
  /** Tapping a stall or crate in the scene. The UI decides what it means. */
  onPickPlayer?: (id: PlayerId) => void;
  /**
   * The lid of this crate has just popped, or its animation was skipped. Lets the UI hold back
   * the contents until then. Fires once per opening; the UI must also have a timeout fallback.
   */
  onCrateRevealed?: (id: PlayerId) => void;
}

/**
 * The isometric port. It only ever sees a GameView, so it cannot leak anything.
 * It works out what to animate by comparing each view (and its log) with the last one.
 */
export interface PortScene {
  /** Null shows an idle port, for the lobby. Also send null between two games, so a rematch starts fresh. */
  update(view: GameView | null): void;
  /** Crates the officer may open right now get a highlight. */
  setPickable(ids: PlayerId[]): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

export type CreateScene = (host: HTMLElement, options: SceneOptions) => Promise<PortScene>;
