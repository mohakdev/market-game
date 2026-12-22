import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { CreateScene, GameClient } from '../contract.ts';
import { UiContext } from './context.ts';
import type { Ui } from './context.ts';
import { read, write } from './hooks.ts';
import { useScene } from './scene.ts';
import { End } from './screens/End.tsx';
import { Game } from './screens/Game.tsx';
import { Closed, Home } from './screens/Home.tsx';
import { Lobby } from './screens/Lobby.tsx';
import './styles/base.css';
import './styles/screens.css';
import './styles/game.css';
import './styles/deals.css';

const SOUND_KEY = 'black-market.sound';
const TOAST_MS = 5000;

export function App({ client, createScene }: { client: GameClient; createScene: CreateScene | null }) {
  const state = useSyncExternalStore(client.subscribe.bind(client), client.getState.bind(client));
  const { view, roomCode, connection } = state;
  const [sound, setSoundOn] = useState(() => read('localStorage', SOUND_KEY) !== 'off');
  const scene = useScene(createScene, view, !sound);
  const { toasts, toast } = useToasts(state.notices);

  const inRoom = roomCode !== null && state.you !== null && connection !== 'closed' && connection !== 'idle';
  useEffect(() => {
    // Leaves other paths alone, such as the dev page.
    if (location.pathname !== '/' && !location.pathname.startsWith('/r/')) return;
    if (inRoom) history.replaceState(null, '', `/r/${roomCode}`);
  }, [inRoom, roomCode]);

  const { hasScene, mountScene, setPickable, onPick } = scene;
  const ui = useMemo((): Ui => ({
    client, state, toast, hasScene, mountScene, setPickable, onPick, sound,
    act: async (action) => {
      const error = await client.act(action);
      // A Ready that lands just after the phase changed needs no explanation.
      const lateReady = action.type === 'setReady' && error?.code === 'wrong_phase';
      if (error && !lateReady) toast(error.message);
      return !error;
    },
    setSound: (on) => { setSoundOn(on); write('localStorage', SOUND_KEY, on ? 'on' : 'off'); },
  }), [client, state, toast, hasScene, mountScene, setPickable, onPick, sound]);

  return (
    <UiContext value={ui}>
      {connection === 'closed' && roomCode ? <Closed />
        : !inRoom ? <Home />
        : !view ? <Lobby />
        : view.phase === 'finished' ? <End view={view} />
        : <Game view={view} isRevealed={scene.isRevealed} />}
      {connection === 'reconnecting' && (
        <p className="reconnecting" role="status">Reconnecting. Your seat is safe.</p>
      )}
      <div className="toasts" role="status">
        {toasts.map((t) => <p key={t.key}>{t.text}</p>)}
      </div>
    </UiContext>
  );
}

function useToasts(notices: { id: number; text: string }[]) {
  const [toasts, setToasts] = useState<{ key: number; text: string }[]>([]);
  const nextKey = useRef(0);
  const seen = useRef(new Set(notices.map((n) => n.id)));
  const toast = useCallback((text: string) => {
    const key = nextKey.current++;
    // The same message again restarts it instead of stacking up.
    setToasts((all) => [...all.filter((t) => t.text !== text), { key, text }].slice(-3));
    setTimeout(() => setToasts((all) => all.filter((t) => t.key !== key)), TOAST_MS);
  }, []);
  useEffect(() => {
    for (const n of notices) {
      if (seen.current.has(n.id)) continue;
      seen.current.add(n.id);
      toast(n.text);
    }
  }, [notices, toast]);
  return { toasts, toast };
}
