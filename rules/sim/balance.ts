/** Bot-vs-bot balance report. Usage: npm run sim -- [games per table size] */
import { BALANCE } from '@black-market/shared';
import type { Balance } from '@black-market/shared';
import { MERCHANT_STYLES, OFFICER_STYLES, makeRng, winnersOf } from '../src/index.ts';
import type { BotStyle } from '../src/index.ts';
import { playGame } from './play.ts';

export interface Tally { played: number; fair: number; won: number; coins: number }
const add = (map: Map<string, Tally>, key: string, fair: number, won: number, coins: number) => {
  const t = map.get(key) ?? { played: 0, fair: 0, won: 0, coins: 0 };
  t.played++; t.fair += fair; t.won += won; t.coins += coins;
  map.set(key, t);
};

/** Mixed tables: every seat gets a random style, then wins are compared with a fair share. */
export function mixedTables(games: number, balance: Balance, sizes = [3, 4, 5, 6], bribes = true) {
  const merchant = new Map<string, Tally>();
  const officer = new Map<string, Tally>();
  const combo = new Map<string, Tally>();
  const seat = new Map<string, Tally>();
  for (const n of sizes) {
    for (let g = 0; g < games; g++) {
      const seed = n * 1_000_003 + g;
      const rng = makeRng(seed);
      const any = <T>(xs: T[]) => xs[Math.floor(rng() * xs.length)]!;
      const styles: BotStyle[] = Array.from({ length: n }, () => ({
        merchant: any(MERCHANT_STYLES), officer: any(OFFICER_STYLES), bribes,
      }));
      const end = playGame(styles, seed, balance);
      const winners = winnersOf(end);
      end.players.forEach((p, order) => {
        const s = styles[Number(p.id.slice(1))]!;
        const won = winners.includes(p.id) ? 1 / winners.length : 0;
        add(merchant, s.merchant, 1 / n, won, p.coins);
        add(officer, s.officer, 1 / n, won, p.coins);
        add(combo, `${s.merchant} + ${s.officer}`, 1 / n, won, p.coins);
        add(seat, `${n}p: officer #${order + 1}`, 1 / n, won, p.coins);
      });
    }
  }
  return { merchant, officer, combo, seat };
}

/** Average coins a merchant style gains per round facing one kind of officer. */
export function matchups(games: number, balance: Balance, n = 5, bribes = true) {
  const rows: Record<string, Record<string, number>> = {};
  for (const m of MERCHANT_STYLES) {
    rows[m] = {};
    for (const o of OFFICER_STYLES) {
      let gained = 0;
      let rounds = 0;
      for (let g = 0; g < games; g++) {
        const rng = makeRng(g);
        const styles: BotStyle[] = Array.from({ length: n }, (_, i) => ({
          merchant: i === 0 ? m : MERCHANT_STYLES[Math.floor(rng() * 3)]!, officer: o, bribes,
        }));
        const end = playGame(styles, g + 77, balance);
        // Everything p0 earned while a merchant: total change minus what they made as officer.
        let asOfficer = 0;
        for (const e of end.log) {
          if (e.type === 'roundStarted' && e.officerId === 'p0') asOfficer += e.wage;
          if (e.type === 'finePaid' && e.officerId === 'p0') asOfficer += e.paid;
          if (e.type === 'honestPayout' && e.officerId === 'p0') asOfficer -= e.paid;
          if (e.type === 'termSettled' && e.outcome.result === 'paid') {
            const deal = end.deals.find((d) => d.id === e.dealId)!;
            const officerThen = end.players[(deal.round - 1) % n]!.id;
            if (officerThen === 'p0') asOfficer += deal.terms[e.termIndex]!.from === 'p0' ? -e.outcome.amount : e.outcome.amount;
          }
        }
        gained += end.players.find((p) => p.id === 'p0')!.coins - balance.startingCoins - asOfficer;
        rounds += end.totalRounds - end.totalRounds / n;
      }
      rows[m][`vs ${o}`] = +(gained / rounds).toFixed(1);
    }
  }
  return rows;
}

const ratio = (t: Tally) => t.won / t.fair;
const table = (map: Map<string, Tally>) =>
  Object.fromEntries([...map].sort((a, b) => ratio(b[1]) - ratio(a[1])).map(([k, t]) => [
    k, { 'wins vs fair share': +ratio(t).toFixed(2), 'avg final coins': +(t.coins / t.played).toFixed(1) },
  ]));

if (import.meta.main) {
  const games = Number(process.argv[2] ?? 2000);
  const started = Date.now();
  const mixed = mixedTables(games, BALANCE);
  console.log(`\n${games} games at each table size (3-6 players), random styles. 1.00 = exactly a fair share of wins.`);
  console.log('\nMERCHANT STYLE'); console.table(table(mixed.merchant));
  console.log('\nOFFICER STYLE'); console.table(table(mixed.officer));
  console.log('\nFULL STRATEGY'); console.table(table(mixed.combo));
  console.log('\nTURN ORDER'); console.table(Object.fromEntries([...mixed.seat].map(([k, t]) => [k, +ratio(t).toFixed(2)])));
  console.log('\nCOINS PER MERCHANT ROUND (5 players)'); console.table(matchups(Math.min(games, 1000), BALANCE));
  console.log('\nSAME, WITH NO BRIBES'); console.table(matchups(Math.min(games, 1000), BALANCE, 5, false));
  const worst = Math.max(...[...mixed.merchant.values(), ...mixed.officer.values(), ...mixed.combo.values()].map(ratio));
  console.log(`\nStrongest strategy wins ${worst.toFixed(2)}x its fair share. Target: 1.50x or less. ${worst <= 1.5 ? 'PASS' : 'FAIL'}`);
  console.log(`(${((Date.now() - started) / 1000).toFixed(1)}s)`);
}
