import { useCallback, useEffect, useRef, useState } from 'react';
import { CRATE_OPEN_MS } from '@black-market/shared';
import type { GameView, PlayerId } from '@black-market/shared';
import type { CreateScene, PortScene } from '../contract.ts';
import { useLatest, useMedia } from './hooks.ts';

const NO_SCENE_BEAT_MS = 700;

/**
 * Owns the single scene for the whole app. The canvas lives in one element that moves between
 * screens, so going from lobby to game never rebuilds it.
 */
export function useScene(createScene: CreateScene | null, view: GameView | null, muted: boolean) {
  const [host] = useState(() => Object.assign(document.createElement('div'), { className: 'scene-host' }));
  const [scene, setScene] = useState<PortScene | null>(null);
  const [failed, setFailed] = useState(false);
  const reducedMotion = useMedia('(prefers-reduced-motion: reduce)');
  const onPick = useRef<((id: PlayerId) => void) | null>(null);
  const hasScene = createScene !== null && !failed;
  const { isRevealed, reveal } = useReveals(view, hasScene ? CRATE_OPEN_MS : NO_SCENE_BEAT_MS);
  const revealRef = useLatest(reveal);

  useEffect(() => {
    if (!createScene) return;
    let gone = false;
    let made: PortScene | null = null;
    // Each attempt gets its own element, so a StrictMode double mount cannot share a canvas.
    const box = Object.assign(document.createElement('div'), { className: 'scene-box' });
    host.append(box);
    createScene(box, {
      reducedMotion,
      onPickPlayer: (id) => onPick.current?.(id),
      onCrateRevealed: (id) => revealRef.current(id),
    }).then((s) => {
      if (gone) return s.destroy();
      made = s;
      setScene(s);
    }).catch((e: unknown) => {
      console.error('The port scene could not start', e);
      if (!gone) setFailed(true);
    });
    return () => {
      gone = true;
      made?.destroy();
      box.remove();
      setScene(null);
    };
  }, [createScene, reducedMotion, host, revealRef]);

  useEffect(() => { scene?.update(view); }, [scene, view]);
  useEffect(() => { scene?.setMuted(muted); }, [scene, muted]);

  const pickable = useRef<PlayerId[]>([]);
  useEffect(() => { scene?.setPickable(pickable.current); }, [scene]);
  const setPickable = useCallback((ids: PlayerId[]) => {
    pickable.current = ids;
    scene?.setPickable(ids);
  }, [scene]);
  const mountScene = useCallback((slot: HTMLElement | null) => {
    if (slot) slot.append(host);
    else host.remove();
  }, [host]);

  return { hasScene, mountScene, setPickable, onPick, isRevealed };
}

/** Holds back what was in an opened crate until its lid pops in the scene. */
function useReveals(view: GameView | null, fallbackMs: number) {
  const known = useRef<{ round: number; seen: Set<PlayerId> } | null>(null);
  const timers = useRef(new Map<PlayerId, ReturnType<typeof setTimeout>>());
  const [hidden, setHidden] = useState<ReadonlySet<PlayerId>>(new Set());

  const reveal = useCallback((id: PlayerId) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setHidden((h) => (h.has(id) ? new Set([...h].filter((x) => x !== id)) : h));
  }, []);

  const opened = view?.players.filter((p) => p.crate?.opened).map((p) => p.id) ?? [];
  // Work out new openings during render, so their contents are never painted even once.
  const fresh = known.current && view && known.current.round === view.round
    ? opened.filter((id) => !known.current!.seen.has(id)) : [];

  useEffect(() => {
    if (!view) {
      known.current = null;
      return;
    }
    if (view.phase === 'inspection' && fresh.length > 0) {
      setHidden((h) => new Set([...h, ...fresh]));
      for (const id of fresh) timers.current.set(id, setTimeout(() => reveal(id), fallbackMs));
    }
    known.current = { round: view.round, seen: new Set(opened) };
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const all = timers.current;
    return () => { all.forEach(clearTimeout); all.clear(); };
  }, []);

  const isRevealed = (id: PlayerId) =>
    opened.includes(id) && (view?.phase !== 'inspection' || (!hidden.has(id) && !fresh.includes(id)));
  return { isRevealed, reveal };
}
