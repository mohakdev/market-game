/** Every balance number and timer in the game lives here. */

export const LEGAL_GOODS = ['tea', 'cloth', 'spice'] as const;
export const CONTRABAND_GOODS = ['gems', 'relics'] as const;
export const GOODS = [...LEGAL_GOODS, ...CONTRABAND_GOODS] as const;

export type LegalGood = (typeof LEGAL_GOODS)[number];
export type ContrabandGood = (typeof CONTRABAND_GOODS)[number];
export type Good = (typeof GOODS)[number];

export interface Balance {
  minPlayers: number;
  maxPlayers: number;
  /** Total rounds, keyed by player count. */
  rounds: Record<number, number>;
  startingCoins: number;
  basePrice: Record<Good, number>;
  /** Buying cost as a percentage of base price. Never moves with the market. */
  buyCostPct: number;
  crateSize: number;
  /** Contraband units in port each round = ceil(this x number of merchants). */
  contrabandPerMerchant: Record<ContrabandGood, number>;
  price: {
    /** Opening sale price, as a percentage of base. */
    startPct: { legal: number; contraband: number };
    minPct: number;
    maxPct: number;
    /** Fall, in points of base price, when the average merchant sells one unit. */
    dropPerUnitPerMerchant: { legal: number; contraband: number };
    /** Rise, in points of base price, when nobody sold any. */
    riseIfUnsold: number;
  };
  officer: {
    wage: number;
    /** Share of crates that may be opened, rounded up. */
    inspectShare: number;
    /** Fine as a percentage of the base value of undeclared goods. */
    finePct: number;
    /** Paid by the officer for each item in an honest crate they opened. */
    honestPayoutPerItem: number;
  };
}

export const BALANCE: Balance = {
  minPlayers: 3,
  maxPlayers: 6,
  rounds: { 3: 6, 4: 4, 5: 5, 6: 6 },
  startingCoins: 50,
  basePrice: { tea: 4, cloth: 5, spice: 6, gems: 12, relics: 16 },
  buyCostPct: 50,
  crateSize: 5,
  contrabandPerMerchant: { gems: 1, relics: 0.5 },
  price: { startPct: { legal: 100, contraband: 120 }, minPct: 50, maxPct: 200, dropPerUnitPerMerchant: { legal: 12, contraband: 8 }, riseIfUnsold: 15 },
  officer: { wage: 10, inspectShare: 0.5, finePct: 50, honestPayoutPerItem: 2 },
};

export const PHASE_SECONDS = {
  market: 20,
  pack: 45,
  deals: 75,
  inspection: 30,
  reveal: 15,
} as const;

/** A merchant with a full crate is marked ready this long after their last change to it. */
export const AUTO_READY_MS = 3_000;

/**
 * Longest the client may take to play a crate opening. The UI reveals contents by then even if the
 * scene never reports back, and the server holds an early phase end at least this long.
 */
export const CRATE_OPEN_MS = 3_500;

export const LIMITS = {
  nicknameLength: 16,
  chatLength: 200,
  /** Chat messages allowed per player in each window. */
  chatBurst: 5,
  chatWindowMs: 5_000,
  promiseLength: 140,
  termsPerDeal: 6,
  maxCoinsPerTerm: 9_999,
  /** Open negotiations between the same two players. */
  openDealsPerPair: 3,
  /** Offers and counter-offers one player may make in a round. */
  offersPerRound: 20,
  /** Times one merchant may add contraband in a round. Stops anyone watching the secret stock by buying and refunding. */
  contrabandBuysPerRound: 12,
  /** Game actions per player per second. */
  actionsPerSecond: 15,
  botTakeoverMs: 20_000,
  /** How long an absent player keeps their seat in the lobby, for example while sharing the link. */
  lobbySeatMs: 150_000,
} as const;

/** WebSocket close codes. The client must not rejoin by itself after any of these. */
export const CLOSE_CODES = { replaced: 4101, removed: 4102, left: 4103, roomClosed: 4104 } as const;

/** Arrives as `code` on a rejected join, with a message that can be shown to the player. */
export const JOIN_ERRORS = { badOptions: 4201, started: 4202, full: 4203 } as const;
