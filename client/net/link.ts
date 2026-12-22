import { Client } from '@colyseus/sdk';
import type { ClientMessage, JoinOptions, ServerMessage } from '@black-market/shared';

/** One live connection to a room. Everything above this file is unaware of Colyseus. */
export interface Link {
  send(message: ClientMessage): void;
  close(): void;
}
export interface LinkEvents {
  onMessage(message: ServerMessage): void;
  onClose(code: number, reason: string | undefined): void;
}
/** `code` null creates a room. */
export type OpenLink = (code: string | null, options: JoinOptions, events: LinkEvents) => Promise<Link>;

export function colyseusLink(endpoint: string): OpenLink {
  const sdk = new Client(endpoint);
  return async (code, options, events) => {
    const room = code === null ? await sdk.create('port', options) : await sdk.joinById(code, options);
    // We rejoin with our own seat token, which also survives a page refresh.
    room.reconnection.enabled = false;
    room.onMessage('m', (message: ServerMessage) => events.onMessage(message));
    room.onLeave((closeCode, reason) => events.onClose(closeCode, reason));
    // Errors after joining are always followed by a close, which is handled above.
    room.onError(() => {});
    return {
      send: (message) => room.send('m', message),
      close: () => void room.leave(),
    };
  };
}
