import { createContext, useContext } from 'react';
import type { GameAction, GameView, PlayerId } from '@black-market/shared';
import type { ClientState, GameClient } from '../contract.ts';
import type { Who } from './logic/names.ts';

export interface Ui {
  client: GameClient;
  state: ClientState;
  toast: (text: string) => void;
  /** Runs an action and shows the server's reason if it is refused. Resolves true on success. */
  act: (action: GameAction) => Promise<boolean>;
  /** Moves the one scene canvas into this element, or takes it away. */
  mountScene: (slot: HTMLElement | null) => void;
  hasScene: boolean;
  setPickable: (ids: PlayerId[]) => void;
  /** Whoever is on screen decides what tapping the scene does. */
  onPick: { current: ((id: PlayerId) => void) | null };
  sound: boolean;
  setSound: (on: boolean) => void;
}
export const UiContext = createContext<Ui | null>(null);
export const useUi = () => useContext(UiContext)!;

/** Extra data available once a game is running. */
export interface InGame {
  view: GameView;
  who: Who;
  /** True once this crate's opening has been shown, so its contents may be named. */
  isRevealed: (id: PlayerId) => boolean;
  openPlayer: (id: PlayerId) => void;
}
export const GameContext = createContext<InGame | null>(null);
export const useGame = () => useContext(GameContext)!;
