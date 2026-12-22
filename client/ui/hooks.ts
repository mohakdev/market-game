import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    useCallback((cb) => {
      const m = matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    }, [query]),
    () => matchMedia(query).matches,
  );
}
/** Room for three columns. Matches the breakpoint in styles/game.css. */
export const useWide = () => useMedia('(min-width: 960px)');

export function read(area: 'localStorage' | 'sessionStorage', key: string): string | null {
  try { return window[area].getItem(key); } catch { return null; }
}
export function write(area: 'localStorage' | 'sessionStorage', key: string, value: string) {
  try { window[area].setItem(key, value); } catch { /* Private browsing: the setting just is not kept. */ }
}

/** Whole seconds left, or null when there is no timer. */
export function useSecondsLeft(endsAt: number | null): number | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (endsAt === null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [endsAt]);
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
}

/** Always calls the newest version of a function. */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/** Keeps the layout inside what the on-screen keyboard leaves visible. */
export function useVisibleViewport() {
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let tallest = vv.height, width = vv.width;
    const update = () => {
      if (Math.abs(vv.width - width) > 40) { width = vv.width; tallest = vv.height; }
      tallest = Math.max(tallest, vv.height);
      const root = document.documentElement.style;
      root.setProperty('--visible-height', `${vv.height}px`);
      root.setProperty('--visible-top', `${vv.offsetTop}px`);
      const typing = document.activeElement?.matches('input, textarea, select') ?? false;
      setKeyboard(typing && vv.height < tallest - 140);
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
      document.documentElement.style.removeProperty('--visible-height');
      document.documentElement.style.removeProperty('--visible-top');
    };
  }, []);
  useEffect(() => {
    if (!keyboard) return;
    // The panel has just shrunk, which can leave the box being typed in out of sight.
    const frame = requestAnimationFrame(() => document.activeElement?.scrollIntoView({ block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [keyboard]);
  return keyboard;
}
