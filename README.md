# Black Market (working title)

A multiplayer browser game: smuggle goods through a night port, and bribe, bluff and deal with whoever is customs officer.

## Play it on this computer

```
npm install
npm run build
npm start
```

Open http://localhost:2567, create a room and add bots. To play with a phone on the same Wi-Fi, open `http://<this computer's IP address>:2567` on it.

Two tabs in the same browser count as two players, so you can test alone.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Run the game server, which also serves the built client |
| `npm run dev:server` and `npm run dev:client` | Develop with live reload, at http://localhost:5173 |
| `npm run check` | Type-check and run all tests |
| `npm run e2e` | Three real browsers and a bot play a full game (needs Chrome and a build) |
| `npm run sim -- 2000` | Bot-vs-bot balance report |
| `npm run watch-game -- 4 7` | Print one bot game (players, seed) |

With the dev client running, `/ui/dev/` shows every screen on demand and `/scene/dev/` plays each animation.

## Settings

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | 2567 | Port to listen on |
| `TRUST_PROXY` | off | Number of proxies in front of the server. Set to `1` on most hosts, or all visitors share one rate limit |
| `VISITOR_IP_HEADER` | off | Header your host always sets to the visitor's address. Use `cf-connecting-ip` on Render, which sits behind Cloudflare. Takes priority over `TRUST_PROXY` |
| `TIME_SCALE` | 1 | Speeds up timers for testing. `0.2` is five times faster |
| `ROOM_LIMIT` | 20 | New rooms per visitor address every ten minutes |

## Put it online

The game is **one always-on Node server**. Rooms live in its memory, which has three consequences:

- Run exactly **one** instance. Turn autoscaling off.
- Serverless hosts (Vercel or Netlify functions) will not work. Use a host that runs a long-lived process and supports WebSockets, such as Render, Railway, Fly.io or any virtual server.
- A restart or a new deployment ends the games in progress. A free plan that sleeps when idle does the same.

The `Dockerfile` builds everything:

```
docker build -t black-market .
docker run -p 2567:2567 black-market
```

On a host that builds from a Git repository:

1. Push this repository and create a **web service** from it, using the Dockerfile.
2. On Render, set `VISITOR_IP_HEADER=cf-connecting-ip`. On other hosts, set `TRUST_PROXY=1`. Most hosts set `PORT` themselves.
3. Set the health check path to `/api/health`.
4. Set the number of instances to 1.
5. Open the public address, create a room, and join it from a phone on mobile data.

Without Docker, use Node 24, build with `npm ci && npm run build` and start with `npm start`.

Behind your own proxy (nginx, Caddy), forward WebSocket upgrades and use HTTPS. Browsers need HTTPS for the share button and for telling tabs apart.

## Layout

| Folder | Contents |
|---|---|
| `shared/` | Types, message schemas and **all balance numbers and timers** (`shared/src/config.ts`) |
| `rules/` | Pure rules, bots, tests and simulation. No networking or rendering |
| `server/` | Rooms, timers, chat, bots and reconnecting |
| `client/ui/` | React panels |
| `client/scene/` | PixiJS port, animation and sound. `ASSETS.md` explains how to swap in final art |
| `client/net/` | Connection, seat recovery and retries |
| `e2e/` | The multi-browser test |

## Rules decided along the way

- Everyone can see everyone's coins. Other players' totals stand still from Pack until Reveal, because a live total would show what a crate cost and so what is in it. The change at Reveal does hint at what an unopened crate held. Fines and honest-crate payouts are public.
- Contraband is one shared stock. The starting amount is public; you learn it has run out only by trying to buy. That does tell a merchant something about what others took, so each merchant may add contraband at most 12 times a round.
- Any item that isn't the declared good is seized if the crate is opened, even a legal one. Declared items still sell.
- "Half the crates" counts only merchants who packed something.
- Totals are rounded down once per crate or payment, so prices may show decimals.
- The declared good follows what you pack until you choose one, so nobody lies by accident.
- A merchant whose crate is full is marked ready 3 seconds after their last change. The pause leaves time to change what they declare, because the last Ready ends the phase. After "Not ready yet", they are not marked again unless the crate changes.
- In the lobby, an absent player keeps their seat for two and a half minutes. In a game, a bot stands in after 20 seconds and the seat can be reclaimed at any time.
- A lobby or finished game closes after 30 minutes without activity.
- Settlement order: escrow, fines, honest payouts, sales, sales shares, handshakes, then the penalty for a broken inspection promise.
- An officer who breaks a promise about opening a crate loses all their coins, that round's income included. The coins go to the port, and everyone is told. Tips and written promises carry no penalty.
- Because of that, an officer cannot agree to promises they could not keep together, such as opening more crates than allowed. Bots and stand-ins always keep these promises.
- If an offerer can no longer pay when their offer is accepted, the other player gets the same answer as for a withdrawn offer. Someone watching closely may still guess why.
- Once everyone is ready in Deals, a 5-second countdown starts. Open offers can be answered, but no new ones made. (Clearing a player's ready mark when they receive an offer would reveal the offer to everyone.)
- Each player may make 20 offers and counter-offers per round.
- Tips about a crate that stayed shut are not confirmed until the game ends.

## Hidden information

`viewFor(state, playerId)` in `rules/src/view.ts` is the only way game data may leave the server. `GameState` must never be sent to a client.
