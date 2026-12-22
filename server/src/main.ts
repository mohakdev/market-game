import { startApp } from './app.ts';
import { logError } from './room.ts';

const { env } = process;

/** TRUST_PROXY=1 for one proxy, 2 for two, and so on. 'true' means 1. */
const trustedProxies = env.TRUST_PROXY === 'true' ? 1 : Number(env.TRUST_PROXY) || 0;
/** Only safe if the host overwrites this header, so visitors cannot forge it. */
const visitorHeader = env.VISITOR_IP_HEADER || null;
const timeScale = Number(env.TIME_SCALE) || 1;
/** New rooms per visitor address every ten minutes. Raise it for automated tests. */
const roomsPerTenMinutes = Number(env.ROOM_LIMIT) || undefined;

// Rooms catch their own errors. A stray rejection is logged, and must not end everyone's game.
process.on('unhandledRejection', (error) => logError('unhandled rejection', error));

const app = await startApp({ port: Number(env.PORT) || 2567, trustedProxies, visitorHeader, timeScale, roomsPerTenMinutes });
console.log(`Black Market server on http://localhost:${app.port}${timeScale === 1 ? '' : ` (time x${timeScale})`}`);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  // Do not wait for ever on a connection that will not close.
  setTimeout(() => process.exit(0), 5_000).unref();
  await app.stop();
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
