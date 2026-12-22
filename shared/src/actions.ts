import { z } from 'zod';
import { BALANCE, GOODS, LEGAL_GOODS } from './config.ts';
import { DealTermsSchema, PlayerIdSchema } from './deals.ts';

const MAX_DEAL_ID = 140;
const dealRef = { dealId: z.string().min(1).max(MAX_DEAL_ID), version: z.int().min(1) };

/** Everything a seated player can do to the game. The sender is attached by the server. */
export const GameActionSchema = z.discriminatedUnion('type', [
  /** Replaces the whole crate; the difference is bought or refunded. */
  z.strictObject({
    type: z.literal('packCrate'),
    items: z.array(z.enum(GOODS)).max(BALANCE.crateSize),
    declared: z.enum(LEGAL_GOODS),
  }),
  z.strictObject({ type: z.literal('setReady'), ready: z.boolean() }),
  z.strictObject({ type: z.literal('offerDeal'), to: PlayerIdSchema, terms: DealTermsSchema }),
  z.strictObject({ type: z.literal('counterDeal'), ...dealRef, terms: DealTermsSchema }),
  z.strictObject({ type: z.literal('acceptDeal'), ...dealRef }),
  /** The recipient rejects; the offerer withdraws. */
  z.strictObject({ type: z.literal('rejectDeal'), ...dealRef }),
  z.strictObject({ type: z.literal('inspectCrate'), crateOf: PlayerIdSchema }),
  /** The recipient of a free-text promise says whether it was kept. */
  z.strictObject({
    type: z.literal('judgePromise'),
    dealId: z.string().min(1).max(MAX_DEAL_ID),
    termIndex: z.int().min(0),
    kept: z.boolean(),
  }),
]);
export type GameAction = z.infer<typeof GameActionSchema>;

export type ActionErrorCode =
  | 'wrong_phase'
  | 'not_allowed'
  | 'unknown_target'
  | 'invalid'
  | 'cannot_afford'
  | 'sold_out'
  | 'stale_offer'
  | 'limit_reached';

export interface ActionError {
  code: ActionErrorCode;
  message: string;
}
