# Black Market strategy guide

## The short version

- **There is no best strategy, only a best answer to the table.** If officers rarely open crates, smuggle. If they open everything they can, ship honest goods.
- **Commit.** Fully honest and fully loaded crates both beat the half-and-half crate at most table sizes.
- **Use your turn as officer.** Never inspecting lowered win rates at every mixed table. It only pays when nearly everyone is honest.
- **Open crates for a reason.** Opening an honest crate costs you up to 10 coins.
- **Stay quiet about small smuggling.** A bribe tells the officer you have something to hide.

## How far to trust the numbers

The win rates come from simulated games between bots, using the game's real rules and current balance settings.

- Expect an error of about 2 to 3 points in the main table, and about 4 points in the "read the table" section.
- **The numbers were measured before officers lost their coins for breaking a promise.** That rule makes bribes more reliable. In a later test with random play styles, smugglers rose from 1.14 to 1.32 times a fair share of wins, and honest traders fell from 1.05 to 0.91.
- Bots cannot read a face, hold a grudge or tell a convincing story. **Treat the numbers as a guide to the economics, not a prediction for a game with friends.**
- Strategies marked *not simulated* are reasoned from the rules.

## Know your crate

Profit at opening prices, after paying for the goods. Legal goods start at 100% of base price and contraband at 120%.

| Crate | Cost | Left shut | Opened | Fine | Beats 5 honest Spice if opened less than |
|---|---|---|---|---|---|
| 5 Tea, declared Tea | 10 | +10 | +20 | none | never |
| 5 Cloth, declared Cloth | 12 | +13 | +23 | none | never |
| 5 Spice, declared Spice | 15 | +15 | +25 | none | (the baseline) |
| 4 Spice + 1 Relic | 20 | +23 | -4 | 8 | 22% of the time |
| 3 Spice + 2 Gems | 21 | +25 | -15 | 12 | 20% |
| 3 Spice + 2 Relics | 25 | +31 | -23 | 16 | 25% |
| 3 Gems + 2 Relics | 34 | +47 | -68 | 34 | 26% |

Two things stand out:

1. **Without a deal, smuggling is a bad bet on average.** The officer can open at least half the crates, well above the 20 to 26% you can afford. You need a bribe, a good bluff or a lazy officer.
2. **Honest crates like being opened.** It pays 2 coins per item, if the officer can afford it.

In round 1 the all-contraband crate is a little safer than it looks. You have only 16 coins left after buying it, so a 34-coin fine takes 16.

## Winning chances at a mixed table

Everyone else plays a random style. "Inspects" means opening crates that look worth it.

| Strategy | 3 players | 4 players | 5 players | 6 players |
|---|---|---|---|---|
| *An equal share* | *33%* | *25%* | *20%* | *17%* |
| Honest, inspects | 38% | 30% | 20% | 22% |
| Half-and-half, no bribe, inspects | 36% | 24% | 20% | 14% |
| Smuggler with bribes, inspects | 37% | 31% | 27% | 23% |
| Smuggler, no bribe, inspects | 37% | 27% | 30% | 23% |
| Honest, never inspects | 19% | 18% | 10% | 11% |
| Smuggler with bribes, never inspects | 24% | 22% | 18% | 15% |

## Merchant strategies

### 1. The honest trader

Pack five of the best-selling legal good and declare it.

- **For:** you cannot be fined, and being opened earns you more. It had the highest average final coins at every table size.
- **Against:** steady income rarely produces the biggest pile. At 5 players, honest traders averaged 137 coins against the smuggler's 113, yet won less often, because one lucky smuggler finishes ahead of everyone.
- **Best when:** officers inspect a lot, or you are already ahead.
- **Tip:** do not follow the crowd. If every merchant sells five Spice, its price drops to the 50% floor next round. Goods nobody sells rise by 15 points.

### 2. The quiet dabbler

Hide one or two contraband items among legal goods, and say nothing.

- **For:** small losses. One hidden Relic is also a poor target: the officer earns only 8 for finding it and pays 10 if wrong, so they need to be about 56% sure before opening is worthwhile.
- **Against:** the profit is small too, only 8 coins more than honest Spice. It drops below an equal share at 6 players (14% against 17%).
- **Best when:** the officer is cautious or short of coins.

### 3. The high roller

Pack as much contraband as you can get.

- **For:** the biggest profit in the game, and the best chance of a runaway win. At 5 players it won 27 to 30%.
- **Against:** getting caught can wipe out two or three good rounds. Stock is limited too: each round brings one Gem per merchant and about half as many Relics, so rivals may get there first.
- **Best when:** officers are lazy or easily bribed, or you are behind and need a big swing.

### 4. The briber

Smuggle, then pay the officer to leave your crate shut.

- **What to offer:** the officer gains 34 coins by opening a 3 Gems + 2 Relics crate, so a smaller bribe only works if they are unsure what is inside. Paying more than 32 leaves you worse off than shipping honest Spice.
- **How to offer it:**
  - *"If my crate stays shut, I pay you X"* is enforced and costs nothing if they open it anyway.
  - *A share of your sales* works when you have spent your coins. About 40% of that crate's sales is worth 32.
  - *Coins now* is the weakest choice. They can take the money and still open the crate.
- **For:** it helps most against active officers. At 5 players, when every opponent inspects selectively, bribing raised the smuggler from 16% to 20%.
- **Against:** the offer itself is a clue. Against officers who never inspect, bribing cut the smuggler's wins from 70% to 53%.
- **Rule of thumb:** bribe for a big crate, stay quiet about a small one.

### 5. The decoy (*not simulated*)

Ship an honest crate but act guilty. Offer a nervous bribe that you expect to be refused, and hope to be opened.

- **For:** being opened earns you 10 coins, costs the officer 10, and uses up an inspection. It also makes your later, real bribes harder to read.
- **Against:** if the officer accepts, you have paid to protect an honest crate. Keep the offer small.
- **Best when:** people have you down as a smuggler.

## Officer strategies

### 6. The selective inspector

Open only the crates that look worth it. How sure you need to be depends on what you expect to find:

| Hidden goods | Fine you collect | Open if you are at least this sure |
|---|---|---|
| 1 Gem | 6 | 63% |
| 1 Relic | 8 | 56% |
| 2 Gems | 12 | 45% |
| 2 Relics | 16 | 38% |
| 3 Gems + 2 Relics | 34 | 23% |

These assume a full crate of five and a merchant who can pay the fine.

- **For:** close to the best result in every simulation, and it leaves room to collect bribes.
- **Against:** it relies on reading people. Clues include who offered a bribe, who was caught before, and who suddenly wants to talk.

### 7. The hardliner

Use every inspection, every round.

- **For:** slightly ahead of selective at most mixed tables, by up to 2 points. It also needs no judgement and scares off smugglers.
- **Against:** terrible at an honest table, where an honest hardliner won only 5%. It can also cost you bribes, since nobody pays an officer who opens crates anyway.

### 8. The bribe collector

Threaten to open everything, then sell your mercy.

- **For:** once a crate is packed, a big smuggler would rather pay a lot than lose 68 coins. Ask for more than the fine you would collect, which is up to 34.
- **Against:** you need a believable threat. Officers who never open anything did badly at mixed tables: 10 to 19% for honest traders, and 18% for a bribing smuggler at 5 players.
- **Do both:** you can open only some of the crates, so take bribes from some merchants and open others.

## Dealing with other merchants (*not simulated*)

- **Sell tips.** Information about someone else's crate is worth coins to the officer, and it can be false. Every lie is shown at the end of the game.
- **Turn attention elsewhere.** Pay the officer only if a rival's crate is inspected. The game enforces it, and it uses up an inspection that could have hit you.
- **Take a share.** Swapping coins now for part of another merchant's sales spreads your risk. Remember that a seized crate may pay you almost nothing.
- **Watch for bets the other side controls.** If an officer says "pay me 20 now, and I will pay you 50 if I open your crate", they simply won't open it.

## Promises

Only terms marked **Enforced** are guaranteed. The officer's word about opening a crate is nearly as good: breaking it costs them all their coins, which go to the port. Tips and written promises are just words.

- **Early on**, keep your word. Whoever you betray may be the officer next round.
- **In the last round**, expect tips and written promises to be broken. Trust enforced terms, and the officer's word if they still have coins to lose.

## Read the table, then switch

Win rates at a 5-player table for someone who inspects selectively. An equal share is 20%.

| What the others do | Honest trader | Smuggler with bribes | Smuggler, no bribe |
|---|---|---|---|
| Officers never inspect | 7% | 53% | **70%** |
| Officers inspect selectively | **33%** | 20% | 16% |
| Officers inspect everything they can | **35%** | 18% | 15% |
| All merchants are smugglers | 17% | 22% | 23% |
| All merchants are honest | 8% | **33%** | 21% |

At an all-honest table, stop inspecting. An honest trader who never opened a crate won 50% there, against 8% for one who inspected selectively.

## A plan to start with

1. **Round 1:** ship honest goods, or hide a single Relic. Watch how often the officer opens crates and who offers bribes.
2. **Middle rounds:** if most crates go unopened, load up on contraband. If they are being opened, stay honest and collect the payouts.
3. **As officer:** open at least one crate you have good reason to suspect. It pays, and people will take your threats seriously.
4. **Last round:** if you think you are ahead, play honest. If you are behind, go for the biggest crate and offer an enforced bribe.

Everyone's coins are public, so you always know who is ahead. Totals update at Reveal. A big jump from an unopened crate usually means contraband got through, so remember who made it.

---

*Based on the settings in `shared/src/config.ts`. If you change prices, stock or fines, these numbers will change too. Run `npm run sim` for an updated balance report.*
