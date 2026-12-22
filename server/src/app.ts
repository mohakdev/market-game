import { join } from 'node:path';
import express from 'express';
import { ErrorCode, Server, ServerError, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { JOIN_ERRORS, JoinOptionsSchema } from '@black-market/shared';
import { GatedServer, IP_HEADER, RateLimit } from './gate.ts';
import { createRoomClass } from './room.ts';
import type { RoomSettings } from './room.ts';

const CLIENT_DIST = join(import.meta.dirname, '../../client/dist');
/** Room for the longest possible deal in any script, and little more. */
const MAX_MESSAGE_BYTES = 16 * 1_024;

export interface AppOptions extends RoomSettings {
  port: number;
  /** How many proxies in front of the server add to X-Forwarded-For. 0 ignores the header. */
  trustedProxies?: number;
  /** A header the host always sets to the visitor's address. Used instead of counting proxies. */
  visitorHeader?: string | null;
  /** Per visitor address. Generous, because friends often share one. */
  roomsPerTenMinutes?: number;
  joinsPerMinute?: number;
  /** Wrong room codes. Low, so codes cannot be guessed. */
  wrongCodesPerMinute?: number;
}

export interface App {
  port: number;
  stop(): Promise<void>;
}

/** Runs the whole game server. One per process, because Colyseus matchmaking is global. */
export async function startApp(options: AppOptions): Promise<App> {
  const { port, trustedProxies = 0, visitorHeader = null, roomsPerTenMinutes = 20, joinsPerMinute = 120, wrongCodesPerMinute = 20, ...roomSettings } = options;
  const http = new GatedServer(trustedProxies, visitorHeader);
  const server = new Server({
    transport: new WebSocketTransport({ server: http, maxPayload: MAX_MESSAGE_BYTES }),
    greet: false,
    // main.ts handles signals. The default also exits on any uncaught error.
    gracefullyShutdown: false,
    express: addRoutes,
  });
  server.define('port', createRoomClass(roomSettings));
  guardMatchmaking(new RateLimit(roomsPerTenMinutes, 600_000), new RateLimit(joinsPerMinute, 60_000), new RateLimit(wrongCodesPerMinute, 60_000));
  await server.listen(port);

  const address = http.address();
  return {
    port: typeof address === 'object' && address ? address.port : port,
    stop: () => server.gracefullyShutdown(false),
  };
}

type Invoke = typeof matchMaker.controller.invokeMethod;
let invokeOriginal: Invoke | null = null;

/** Only `create` and `joinById` exist, so nobody can wander into a stranger's room. */
function guardMatchmaking(creating: RateLimit, joining: RateLimit, wrong: RateLimit) {
  const { controller } = matchMaker;
  invokeOriginal ??= controller.invokeMethod.bind(controller) as Invoke;
  const original = invokeOriginal;
  controller.exposedMethods = ['create', 'joinById'];
  // Colyseus's own statuses clash with Cloudflare's, which then replaces the reply with its error page.
  controller.standardHttpStatus = true;
  controller.invokeMethod = (async (method, target, clientOptions, auth) => {
    const visitor = auth?.headers.get(IP_HEADER) ?? 'unknown';
    if (!(method === 'create' ? creating : joining).allow(visitor) || (method === 'joinById' && wrong.exceeded(visitor))) {
      throw new ServerError(429, 'Too many tries from your network. Wait a minute and try again.');
    }
    // Checked again in the room. Doing it here means a bad request never creates one.
    const parsed = JoinOptionsSchema.safeParse(clientOptions);
    if (!parsed.success) throw new ServerError(JOIN_ERRORS.badOptions, 'Enter a nickname of 1 to 16 characters.');
    if (method === 'create') return original(method, target, parsed.data, auth);
    try {
      return await original(method, target.toUpperCase(), parsed.data, auth);
    } catch (error) {
      if ((error as { code?: unknown }).code === ErrorCode.MATCHMAKE_INVALID_ROOM_ID) wrong.allow(visitor);
      throw error;
    }
  }) as Invoke;
}

function addRoutes(app: express.Application) {
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const host = /^[\w.:[\]-]+$/.test(req.headers.host ?? '') ? req.headers.host : null;
    res.set({
      'Content-Security-Policy': [
        "default-src 'self'",
        // Older Safari does not count WebSockets as 'self'.
        `connect-src 'self' data: blob:${host ? ` ws://${host} wss://${host}` : ''}`,
        "img-src 'self' data: blob:",
        "media-src 'self' data: blob:",
        "font-src 'self' data:",
        "style-src 'self' 'unsafe-inline'",
        "worker-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'self'",
      ].join('; '),
      'X-Content-Type-Options': 'nosniff',
      // The address holds the room code.
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });
  app.get('/api/health', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ ok: true });
  });
  app.use(express.static(CLIENT_DIST, {
    setHeaders: (res, path) => {
      const hashed = path.startsWith(join(CLIENT_DIST, 'assets'));
      res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  }));
  app.get('/r/:code', (_req, res) => {
    res.sendFile(join(CLIENT_DIST, 'index.html'), { headers: { 'Cache-Control': 'no-cache' } }, (error) => {
      if (error && !res.headersSent) res.status(404).type('text').send('The game client has not been built yet.');
    });
  });
  app.use((_req, res) => {
    res.status(404).type('text').send('Not found');
  });
}
