import type { Balance, ContrabandGood, Good, LegalGood } from './config.ts';
import type { Deal, DealTerm, DealView, PlayerId, TermOutcome } from './deals.ts';

export type Phase = 'market' | 'pack' | 'deals' | 'inspection' | 'reveal' | 'finished';

export interface Crate {
  items: Good[];
  declared: LegalGood;
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  /** Spendable coins. Escrowed coins are not included. */
  coins: number;
}

/** Full truth. Server only: never send this to a client; send `viewFor` instead. */
export interface GameState {
  balance: Balance;
  /** Officer rotation order, shuffled from the seed. */
  players: PlayerState[];
  round: number;
  totalRounds: number;
  phase: Phase;
  officerId: PlayerId;
  /** Sale prices as whole percentages of base price. */
  pricePct: Record<Good, number>;
  stockStart: Record<ContrabandGood, number>;
  stockLeft: Record<ContrabandGood, number>;
  /** This round's crates. Merchants without an entry packed nothing. */
  crates: Record<PlayerId, Crate>;
  opened: PlayerId[];
  ready: PlayerId[];
  deals: Deal[];
  /** Offers and counters made this round, per player. */
  offersMade: Record<PlayerId, number>;
  /** Times each merchant added contraband this round. */
  contrabandBuys: Record<PlayerId, number>;
  log: LogEntry[];
  /** Net coins created by the bank, so tests can prove no coin appears or vanishes. */
  bankIssued: number;
}

export type GameEvent =
  | { type: 'roundStarted'; officerId: PlayerId; wage: number }
  | { type: 'crateSealed'; merchantId: PlayerId; count: number; declared: LegalGood }
  | { type: 'dealOffered'; dealId: string; by: PlayerId; to: PlayerId; terms: DealTerm[]; version: number }
  | { type: 'dealClosed'; dealId: string; how: 'rejected' | 'unavailable' | 'expired' }
  /** Only the offerer hears why their offer fell through. */
  | { type: 'offerLapsed'; dealId: string }
  | { type: 'dealAccepted'; dealId: string; by: PlayerId; terms: DealTerm[] }
  /** The public hint that two players have an arrangement. */
  | { type: 'dealMade'; players: [PlayerId, PlayerId] }
  | { type: 'crateOpened'; merchantId: PlayerId; items: Good[]; declared: LegalGood; honest: boolean }
  | { type: 'finePaid'; merchantId: PlayerId; officerId: PlayerId; due: number; paid: number; seized: Good[] }
  | { type: 'honestPayout'; merchantId: PlayerId; officerId: PlayerId; due: number; paid: number }
  | { type: 'termSettled'; dealId: string; termIndex: number; outcome: TermOutcome }
  | { type: 'goodsSold'; merchantId: PlayerId; items: Good[]; revenue: number }
  /** The truth about every crate, for the end screen. */
  | { type: 'crateTruth'; merchantId: PlayerId; items: Good[]; declared: LegalGood; honest: boolean; opened: boolean }
  | { type: 'pricesChanged'; pricePct: Record<Good, number> }
  | { type: 'gameFinished'; winners: PlayerId[]; coins: Record<PlayerId, number> };

export type LogEntry = GameEvent & {
  seq: number;
  round: number;
  phase: Phase;
  /** 'all', or exactly who may see it before the game ends. An empty list means nobody. */
  visibleTo: 'all' | PlayerId[];
};

export type VisibleLogEntry = GameEvent & { seq: number; round: number; phase: Phase };

export interface PlayerView {
  id: PlayerId;
  name: string;
  ready: boolean;
  /** Null for other players until the game ends. */
  coins: number | null;
  /** Null for the officer, while packing, and for merchants who packed nothing. */
  crate: null | {
    count: number;
    declared: LegalGood;
    opened: boolean;
    /** Null unless it is yours or it has been opened. */
    items: Good[] | null;
  };
}

/** Everything one player is allowed to know. Safe to send to that player only. */
export interface GameView {
  you: PlayerId;
  balance: Balance;
  round: number;
  totalRounds: number;
  phase: Phase;
  officerId: PlayerId;
  /** In officer rotation order. */
  players: PlayerView[];
  pricePct: Record<Good, number>;
  /** Contraband that arrived this round. What is left stays secret. */
  stockStart: Record<ContrabandGood, number>;
  inspectionsAllowed: number;
  /** Your coins locked in accepted deals. */
  escrow: number;
  /** Percentage of your sales already promised this round. */
  salesPromisedPct: number;
  /** Your deals, or everyone's once the game has ended. */
  deals: DealView[];
  log: VisibleLogEntry[];
  winners: PlayerId[] | null;
}
