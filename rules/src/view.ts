import type { Deal, DealView, GameState, GameView, LogEntry, PlayerId, VisibleLogEntry } from '@black-market/shared';
import { acceptedThisRound, promisedShare } from './dealing.ts';
import { inspectionsAllowed } from './economy.ts';
import { isSecretClaim, winnersOf } from './engine.ts';

/**
 * The only way game data may leave the server. Each field is copied by name, so a new
 * field on GameState stays private until someone adds it here on purpose.
 */
export function viewFor(state: GameState, viewer: PlayerId): GameView {
  if (!state.players.some((p) => p.id === viewer)) throw new Error('Viewer is not in this game');
  const over = state.phase === 'finished';
  const sealed = state.phase !== 'market' && state.phase !== 'pack';

  return {
    you: viewer,
    balance: state.balance,
    round: state.round,
    totalRounds: state.totalRounds,
    phase: state.phase,
    officerId: state.officerId,
    players: state.players.map((p) => {
      const mine = p.id === viewer;
      const crate = state.crates[p.id];
      const opened = state.opened.includes(p.id);
      return {
        id: p.id,
        name: p.name,
        ready: state.ready.includes(p.id),
        coins: mine ? p.coins : p.publicCoins,
        crate:
          crate && (sealed || mine)
            ? {
                count: crate.items.length,
                declared: crate.declared,
                opened,
                items: mine || opened || over ? [...crate.items] : null,
              }
            : null,
      };
    }),
    pricePct: { ...state.pricePct },
    stockStart: { ...state.stockStart },
    // Before sealing, this would reveal how many merchants have started packing.
    inspectionsAllowed: sealed ? inspectionsAllowed(state) : 0,
    escrow: lockedCoins(state, viewer),
    salesPromisedPct: promisedShare(state, viewer),
    deals: state.deals
      .filter((d) => over || d.parties.includes(viewer))
      .map((d) => dealView(state, d, viewer, over)),
    log: state.log.filter((e) => canSee(e, viewer, over)).map(forClient),
    winners: over ? winnersOf(state) : null,
  };
}

const canSee = (e: LogEntry, viewer: PlayerId, over: boolean) =>
  over || e.visibleTo === 'all' || e.visibleTo.includes(viewer);

/** Renumbered per viewer: gaps in the real sequence would reveal how much is happening in secret. */
function forClient({ visibleTo: _, ...entry }: LogEntry, index: number): VisibleLogEntry {
  return { ...entry, seq: index };
}

function lockedCoins(state: GameState, id: PlayerId): number {
  let total = 0;
  for (const deal of acceptedThisRound(state)) {
    deal.terms.forEach((t, i) => {
      if (t.kind === 'coinsIf' && t.from === id && deal.outcomes[i] === null) total += t.amount;
    });
  }
  return total;
}

function dealView(state: GameState, deal: Deal, viewer: PlayerId, over: boolean): DealView {
  const hideWhy = !over && deal.offeredBy !== viewer && (deal.status === 'withdrawn' || deal.status === 'lapsed');
  return {
    id: deal.id,
    round: deal.round,
    parties: deal.parties,
    version: deal.version,
    offeredBy: deal.offeredBy,
    terms: deal.terms,
    status: hideWhy ? 'unavailable' : deal.status,
    outcomes: deal.outcomes.map((o, i) => (!over && o && isSecretClaim(state, deal, i) ? { result: 'unjudged' } : o)),
  };
}
