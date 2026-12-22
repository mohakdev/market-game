# Black Market (working title)

A multiplayer browser game: smuggle goods through a night port, and bribe, bluff and deal with whoever is customs officer.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Install everything |
| `npm run check` | Type-check and run all tests |
| `npm run sim -- 2000` | Bot-vs-bot balance report |
| `npm run watch-game -- 4 7` | Print one bot game (players, seed) |

## Layout

| Folder | Contents |
|---|---|
| `shared/` | Types, message schemas and **all balance numbers and timers** (`shared/src/config.ts`) |
| `rules/` | Pure rules, bots, tests and simulation. No networking or rendering |

## Rules decided along the way

- Coin balances are private until the end. Fines and honest-crate payouts are public.
- Contraband is one shared stock. The starting amount is public; you learn it has run out only by trying to buy.
- Any item that isn't the declared good is seized if the crate is opened, even a legal one. Declared items still sell.
- "Half the crates" counts only merchants who packed something.
- Totals are rounded down once per crate or payment, so prices may show decimals.
- Settlement order: escrow, fines, honest payouts, sales, sales shares, handshakes.
- If an offerer can no longer pay when their offer is accepted, the other player just sees "unavailable".
- Tips about a crate that stayed shut are not confirmed until the game ends.

## Hidden information

`viewFor(state, playerId)` in `rules/src/view.ts` is the only way game data may leave the server. `GameState` must never be sent to a client.
