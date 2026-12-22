import { randomBytes, randomInt } from 'node:crypto';
import { Room, ServerError } from '@colyseus/core';
import type { Client } from '@colyseus/core';
import { CLOSE_CODES, JOIN_ERRORS, JoinOptionsSchema } from '@black-market/shared';
import type { PlayerId } from '@black-market/shared';
import { GameHost } from './host.ts';
import type { HostOptions, HostPorts } from './host.ts';
import { CODE_LENGTH, CODE_LETTERS } from './text.ts';

const MAX_ROOMS = 1_000;
/** A flood guard only. Going over it disconnects the client. */
const MAX_MESSAGES_PER_SECOND = 60;

const codesInUse = new Set<string>();

function claimCode(): string {
  if (codesInUse.size >= MAX_ROOMS) throw new ServerError(503, 'The port is full right now. Try again later.');
  for (;;) {
    const code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
    if (codesInUse.has(code)) continue;
    codesInUse.add(code);
    return code;
  }
}

/** Never log message contents: they hold tokens, private chats and crates. */
export function logError(where: string, error: unknown) {
  console.error(`[${where}]`, error instanceof Error ? error.stack : error);
}

export type RoomSettings = Omit<HostOptions, 'roomCode'>;

/** Connects sockets to a GameHost. All rules live there. */
export function createRoomClass(settings: RoomSettings) {
  return class PortRoom extends Room {
    host!: GameHost;
    /** The one live connection for each player. Anything else is stale and ignored. */
    live = new Map<PlayerId, Client>();
    playerOf = new WeakMap<Client, PlayerId>();

    override onCreate() {
      // The host decides when the room is finished, so a refresh cannot destroy it.
      this.autoDispose = false;
      // No synced state: everything goes out as messages to one player.
      this.patchRate = null;
      this.maxMessagesPerSecond = MAX_MESSAGES_PER_SECOND;
      this.roomId = claimCode();
      this.host = new GameHost(this.ports(), { ...settings, roomCode: this.roomId });

      this.onMessage('m', (client: Client, message: unknown) => this.receive(client, message));
      // Without this, Colyseus disconnects anyone who sends an unknown message type.
      this.onMessage('*', (client: Client) => this.receive(client, null));
    }

    override onJoin(client: Client, options: unknown) {
      const parsed = JoinOptionsSchema.safeParse(options);
      if (!parsed.success) throw new ServerError(JOIN_ERRORS.badOptions, 'Enter a nickname of 1 to 16 characters.');
      const result = this.host.join(parsed.data);
      if (!result.ok) throw new ServerError(result.code, result.message);

      const id = result.playerId;
      const old = this.live.get(id);
      this.live.set(id, client);
      this.playerOf.set(client, id);
      if (old) {
        old.send('m', { type: 'notice', message: 'You opened the game somewhere else, so this window has stopped.' });
        old.leave(CLOSE_CODES.replaced, 'Opened somewhere else');
      }
      this.host.connect(id);
    }

    override onLeave(client: Client) {
      const id = this.currentPlayer(client);
      if (!id) return;
      this.live.delete(id);
      this.host.disconnect(id);
    }

    override onDispose() {
      this.host?.dispose();
      codesInUse.delete(this.roomId);
    }

    receive(client: Client, message: unknown) {
      const id = this.currentPlayer(client);
      if (!id) return;
      try {
        this.host.receive(id, message);
      } catch (error) {
        logError('message', error);
      }
    }

    currentPlayer(client: Client): PlayerId | null {
      const id = this.playerOf.get(client);
      return id !== undefined && this.live.get(id) === client ? id : null;
    }

    ports(): HostPorts {
      return {
        now: () => Math.round(performance.timeOrigin + performance.now()),
        after: (ms, run) => {
          const timer = setTimeout(run, ms);
          return () => clearTimeout(timer);
        },
        random: () => randomInt(2 ** 32) / 2 ** 32,
        newToken: () => randomBytes(24).toString('base64url'),
        send: (to, message) => this.live.get(to)?.send('m', message),
        close: (id, code, reason) => {
          const client = this.live.get(id);
          this.live.delete(id);
          client?.leave(code, reason);
        },
        shutDown: (why) => {
          this.host.dispose();
          for (const client of this.live.values()) {
            const message = why === 'error' ? 'Something went wrong and this room has closed. Sorry!' : 'This room has closed.';
            client.send('m', { type: 'notice', message });
          }
          this.disconnect(CLOSE_CODES.roomClosed).catch((error) => logError('close room', error));
        },
        logError,
      };
    }
  };
}
