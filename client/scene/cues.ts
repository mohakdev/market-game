/**
 * Turns successive GameViews into animation cues. Pure.
 *
 * Log entries are matched by content, never by `seq`: the server renumbers `seq` for each
 * viewer, and it shifts when hidden entries appear at the end of the game.
 *
 * Nothing here reads the items of an unopened crate, not even your own, nor deal terms.
 */
import type { GameView, Good, LegalGood, Phase, PlayerId } from '@black-market/shared';

export interface CrateLook {
  /** yard: waiting at customs. opened: lid off, still at customs. shipped: gone through the gate. */
  place: 'yard' | 'opened' | 'shipped';
  count: number;
  declared: LegalGood;
  /** Only for opened crates. */
  items: Good[] | null;
  honest: boolean | null;
}

/** What the port should look like once every animation has finished. */
export interface SceneState {
  round: number;
  phase: Phase;
  officerId: PlayerId;
  crates: Record<PlayerId, CrateLook>;
  ready: PlayerId[];
  winners: PlayerId[];
}

export interface Transfer { from: PlayerId; to: PlayerId; amount: number }

export type Cue =
  | { kind: 'phase'; phase: Phase }
  | { kind: 'round'; officerId: PlayerId }
  | { kind: 'seal'; ids: PlayerId[] }
  | { kind: 'deal'; players: [PlayerId, PlayerId] }
  | { kind: 'open'; id: PlayerId; items: Good[]; declared: LegalGood; honest: boolean }
  | { kind: 'depart'; ids: PlayerId[] }
  | { kind: 'coins'; transfers: Transfer[] }
  | { kind: 'finish'; winners: PlayerId[] };

/** `snap`: jump straight to the settled state. `rebuild`: the cast changed too. */
export type Change = { snap: true; rebuild: boolean } | { snap: false; cues: Cue[] };

export const PHASE_ORDER: Phase[] = ['market', 'pack', 'deals', 'inspection', 'reveal', 'finished'];
const at = (phase: Phase) => PHASE_ORDER.indexOf(phase);

export function settledState(view: GameView): SceneState {
  const crates: Record<PlayerId, CrateLook> = {};
  // While packing, only your own crate is in the view. Every stall must look the same, so ignore it.
  if (at(view.phase) >= at('deals')) {
    for (const { id, crate } of view.players) {
      if (!crate) continue;
      crates[id] = {
        place: crate.opened ? 'opened' : at(view.phase) >= at('reveal') ? 'shipped' : 'yard',
        count: crate.count,
        declared: crate.declared,
        items: crate.opened ? crate.items : null,
        honest: crate.opened && crate.items ? crate.items.every((g) => g === crate.declared) : null,
      };
    }
  }
  return {
    round: view.round,
    phase: view.phase,
    officerId: view.officerId,
    crates,
    ready: view.players.filter((p) => p.ready).map((p) => p.id),
    winners: view.winners ?? [],
  };
}

const sameCast = (a: GameView, b: GameView) =>
  a.players.length === b.players.length && a.players.every((p, i) => p.id === b.players[i]!.id && p.name === b.players[i]!.name);

const pairKey = (players: [PlayerId, PlayerId]) => [...players].sort().join('|');

export function diffViews(prev: GameView | null, next: GameView): Change {
  if (!prev || !sameCast(prev, next)) return { snap: true, rebuild: true };
  const newGame = next.round < prev.round
    || (next.round === prev.round && at(next.phase) < at(prev.phase));
  if (newGame) return { snap: true, rebuild: false };

  const newRound = next.round > prev.round;
  const steps = (next.round - prev.round) * at('finished') + at(next.phase) - at(prev.phase);
  // One missed phase can still be played out. More means we were away: do not replay history.
  if (steps > 2) return { snap: true, rebuild: false };

  const cues: Cue[] = [];
  const before = settledState(prev);
  const after = settledState(next);
  const oldCrates = newRound ? {} : before.crates;

  if (newRound) cues.push({ kind: 'round', officerId: next.officerId });

  const sealed = Object.keys(after.crates).filter((id) => !oldCrates[id]);
  if (sealed.length) cues.push({ kind: 'seal', ids: sealed });

  // Announce inspection before its openings, but reveal and finish after them.
  const phaseCue: Cue[] = next.phase !== prev.phase || newRound ? [{ kind: 'phase', phase: next.phase }] : [];
  if (at(next.phase) < at('reveal')) cues.push(...phaseCue.splice(0));

  cues.push(...newDeals(newRound ? null : prev, next));

  const fresh = next.log.filter((e) => e.round === next.round);
  for (const e of fresh) {
    if (e.type !== 'crateOpened' || oldCrates[e.merchantId]?.place === 'opened') continue;
    cues.push({ kind: 'open', id: e.merchantId, items: e.items, declared: e.declared, honest: e.honest });
  }
  cues.push(...phaseCue);

  const settledNow = at(next.phase) >= at('reveal') && (newRound || at(prev.phase) < at('reveal'));
  if (settledNow) {
    const leaving = Object.keys(after.crates).filter((id) => after.crates[id]!.place === 'shipped');
    const transfers = fresh.flatMap((e): Transfer[] =>
      e.type === 'finePaid' && e.paid > 0 ? [{ from: e.merchantId, to: e.officerId, amount: e.paid }]
      : e.type === 'honestPayout' && e.paid > 0 ? [{ from: e.officerId, to: e.merchantId, amount: e.paid }]
      : []);
    if (transfers.length) cues.push({ kind: 'coins', transfers });
    if (leaving.length) cues.push({ kind: 'depart', ids: leaving });
  }
  if (next.phase === 'finished' && prev.phase !== 'finished') cues.push({ kind: 'finish', winners: after.winners });
  return { snap: false, cues };
}

/** The same two players may deal several times a round, so compare how many deals each pair has made. */
function newDeals(prev: GameView | null, next: GameView): Cue[] {
  const seen = new Map<string, number>();
  for (const e of prev?.log ?? []) {
    if (e.type === 'dealMade' && e.round === next.round) {
      seen.set(pairKey(e.players), (seen.get(pairKey(e.players)) ?? 0) + 1);
    }
  }
  const cues: Cue[] = [];
  for (const e of next.log) {
    if (e.type !== 'dealMade' || e.round !== next.round) continue;
    const left = seen.get(pairKey(e.players)) ?? 0;
    if (left > 0) seen.set(pairKey(e.players), left - 1);
    else cues.push({ kind: 'deal', players: e.players });
  }
  return cues;
}
