import { z } from 'zod';
import { GameActionSchema } from './actions.ts';
import type { ActionError } from './actions.ts';
import { LIMITS } from './config.ts';
import { PlayerIdSchema } from './deals.ts';
import type { PlayerId } from './deals.ts';
import type { GameView } from './game.ts';

export const NicknameSchema = z.string().trim().min(1).max(LIMITS.nicknameLength);

/** Room join options. `seatToken` reclaims a seat after a refresh or a dropped connection. */
export const JoinOptionsSchema = z.strictObject({
  nickname: NicknameSchema,
  seatToken: z.string().min(16).max(128).optional(),
});
export type JoinOptions = z.infer<typeof JoinOptionsSchema>;

export const ClientMessageSchema = z.discriminatedUnion('type', [
  /** `requestId` is echoed in the result so the UI can match errors to buttons. */
  z.strictObject({ type: z.literal('action'), requestId: z.int().min(0), action: GameActionSchema }),
  z.strictObject({
    type: z.literal('chat'),
    /** Null for public chat. */
    to: PlayerIdSchema.nullable(),
    text: z.string().trim().min(1).max(LIMITS.chatLength),
  }),
  z.strictObject({ type: z.literal('mute'), playerId: PlayerIdSchema, muted: z.boolean() }),
  z.strictObject({ type: z.literal('addBot') }),
  z.strictObject({ type: z.literal('removeSeat'), playerId: PlayerIdSchema }),
  z.strictObject({ type: z.literal('startGame') }),
  /** Host only, once the game has finished: everyone goes back to the lobby with the same seats. */
  z.strictObject({ type: z.literal('playAgain') }),
  z.strictObject({ type: z.literal('leave') }),
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

export interface ChatMessage {
  id: number;
  from: PlayerId;
  to: PlayerId | null;
  text: string;
  sentAt: number;
}

export interface SeatInfo {
  playerId: PlayerId;
  name: string;
  /** 'standIn' is a bot covering for a person who can still come back. */
  control: 'human' | 'bot' | 'standIn';
  connected: boolean;
}

export type ServerMessage =
  /** Sent to one player only. The token is a secret. */
  | { type: 'seated'; playerId: PlayerId; seatToken: string; roomCode: string }
  | { type: 'room'; hostId: PlayerId; seats: SeatInfo[]; started: boolean }
  /** Built per player. `serverNow` lets the client correct for clock skew. */
  | { type: 'view'; view: GameView; phaseEndsAt: number | null; serverNow: number }
  | { type: 'actionResult'; requestId: number; error: ActionError | null }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'chatHistory'; messages: ChatMessage[]; muted: PlayerId[] }
  | { type: 'notice'; message: string };

/** WebSocket close codes. The client must not rejoin by itself after any of these. */
export const CLOSE_CODES = { replaced: 4101, removed: 4102, left: 4103, roomClosed: 4104 } as const;

/** Arrives as `code` on a rejected join, with a message that can be shown to the player. */
export const JOIN_ERRORS = { badOptions: 4201, started: 4202, full: 4203 } as const;
