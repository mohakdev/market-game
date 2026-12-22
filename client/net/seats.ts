/** Remembers which seat this browser holds, so a refresh or a closed tab can get it back. */
export interface SavedSeat { nickname: string; seatToken: string }

const key = (code: string) => `black-market.seat.${code}`;

// Storage can throw when it is blocked or full. Losing seat recovery is better than crashing.
const quietly = <T>(fn: () => T): T | null => {
  try { return fn(); } catch { return null; }
};

export function saveSeat(code: string, seat: SavedSeat) {
  const text = JSON.stringify(seat);
  quietly(() => sessionStorage.setItem(key(code), text));
  quietly(() => localStorage.setItem(key(code), text));
}

export function forgetSeat(code: string) {
  quietly(() => sessionStorage.removeItem(key(code)));
  quietly(() => localStorage.removeItem(key(code)));
}

export function savedSeat(code: string): SavedSeat | null {
  return quietly(() => {
    const text = sessionStorage.getItem(key(code)) ?? localStorage.getItem(key(code));
    const seat = text ? (JSON.parse(text) as Partial<SavedSeat>) : null;
    return typeof seat?.nickname === 'string' && typeof seat.seatToken === 'string'
      ? { nickname: seat.nickname, seatToken: seat.seatToken }
      : null;
  });
}

const release = new Map<string, () => void>();

/**
 * Claims a seat for this tab. False means another tab in this browser is already using it, so
 * opening the link again should offer a new seat instead of stealing the old one.
 */
export async function claimSeat(seatToken: string): Promise<boolean> {
  if (release.has(seatToken)) return true;
  // Missing on plain http (for example a phone on the local network): assume the seat is free.
  if (typeof navigator === 'undefined' || !navigator.locks) return true;
  return new Promise((resolve) => {
    // A refresh can overlap briefly with the page it replaces, so wait a moment before giving up.
    const giveUp = new AbortController();
    const timer = setTimeout(() => giveUp.abort(), 700);
    navigator.locks
      .request(`black-market.${seatToken}`, { signal: giveUp.signal }, () => {
        clearTimeout(timer);
        resolve(true);
        return new Promise<void>((done) => release.set(seatToken, done));
      })
      .catch(() => resolve(false));
  });
}

export function releaseSeat(seatToken: string) {
  release.get(seatToken)?.();
  release.delete(seatToken);
}
