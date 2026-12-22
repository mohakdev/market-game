import { z } from 'zod';
import { LIMITS } from './config.ts';

export const PlayerIdSchema = z.string().min(1).max(64);
export type PlayerId = z.infer<typeof PlayerIdSchema>;

const coins = z.int().min(1).max(LIMITS.maxCoinsPerTerm);

/** Enforced by the server. */
export const BindingTermSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('coinsNow'), from: PlayerIdSchema, amount: coins }),
  z.strictObject({
    kind: z.literal('coinsIf'),
    from: PlayerIdSchema,
    amount: coins,
    crateOf: PlayerIdSchema,
    condition: z.enum(['inspected', 'notInspected']),
  }),
  z.strictObject({
    kind: z.literal('salesShare'),
    from: PlayerIdSchema,
    percent: z.int().min(1).max(100),
  }),
]);
export type BindingTerm = z.infer<typeof BindingTermSchema>;

/**
 * NOT enforced. Everything except free text is judged automatically.
 * An officer who breaks a promise about opening a crate loses all their coins to the port.
 */
export const HandshakeSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('willInspect'), crateOf: PlayerIdSchema }),
  z.strictObject({ type: z.literal('wontInspect'), crateOf: PlayerIdSchema }),
  /** Claims ("tips") about a crate, true or false. */
  z.strictObject({ type: z.literal('crateHonest'), crateOf: PlayerIdSchema }),
  z.strictObject({ type: z.literal('crateHasContraband'), crateOf: PlayerIdSchema }),
  z.strictObject({
    type: z.literal('freeText'),
    text: z.string().trim().min(1).max(LIMITS.promiseLength),
  }),
]);
export type Handshake = z.infer<typeof HandshakeSchema>;

export const HandshakeTermSchema = z.strictObject({
  kind: z.literal('handshake'),
  from: PlayerIdSchema,
  promise: HandshakeSchema,
});
export type HandshakeTerm = z.infer<typeof HandshakeTermSchema>;

export const DealTermSchema = z.union([BindingTermSchema, HandshakeTermSchema]);
export type DealTerm = z.infer<typeof DealTermSchema>;

export const DealTermsSchema = z.array(DealTermSchema).min(1).max(LIMITS.termsPerDeal);

export type DealStatus =
  | 'open'
  | 'accepted'
  | 'rejected'
  /** Taken back by whoever made the current offer. */
  | 'withdrawn'
  /** The offerer could no longer honour it when it was accepted. */
  | 'lapsed'
  /** Still open when the Deals phase ended. */
  | 'expired';

export type TermOutcome =
  /** Coins moved. For a sales share this may be 0. */
  | { result: 'paid'; amount: number }
  /** Escrow went back to the payer. */
  | { result: 'returned'; amount: number }
  | { result: 'kept' }
  | { result: 'broken' }
  /** Free text the recipient has not judged. */
  | { result: 'unjudged' };

export interface Deal {
  id: string;
  round: number;
  /** Who opened the negotiation, then who they approached. */
  parties: [PlayerId, PlayerId];
  /** Goes up on every counter. Accepting names the version, so a stale accept fails. */
  version: number;
  /** Who made the current offer; only the other party may accept it. */
  offeredBy: PlayerId;
  terms: DealTerm[];
  status: DealStatus;
  /** One per term; null until resolved. */
  outcomes: (TermOutcome | null)[];
}

/** What a party sees. `unavailable` covers withdrawn and lapsed, so nobody learns who is broke. */
export interface DealView extends Omit<Deal, 'status'> {
  status: DealStatus | 'unavailable';
}
