/** Prints one bot game as a readable story. Usage: npm run watch-game -- [players] [seed] */
import { casualBot, makeRng } from '../src/index.ts';
import { playGame } from './play.ts';

const n = Number(process.argv[2] ?? 4);
const seed = Number(process.argv[3] ?? Date.now() % 100_000);
const rng = makeRng(seed);
const styles = Array.from({ length: n }, () => casualBot(rng));
const end = playGame(styles, seed);
console.log(`Seed ${seed}. ${styles.map((s, i) => `p${i}: ${s.merchant}/${s.officer}`).join(', ')}`);
for (const e of end.log) {
  if (e.type === 'roundStarted') console.log(`\n== Round ${e.round}: ${e.officerId} is officer ==`);
  if (e.type === 'crateTruth') console.log(`  ${e.merchantId} declared ${e.declared}, packed ${e.items.join(' ')} ${e.honest ? '(honest)' : '(LIE)'}${e.opened ? ' [opened]' : ''}`);
  if (e.type === 'dealAccepted') console.log(`  deal ${e.dealId}: ${e.terms.map((t) => t.kind === 'handshake' ? `"${t.promise.type}"` : `${t.from} ${t.kind} ${'amount' in t ? t.amount : `${t.percent}%`}`).join(', ')}`);
  if (e.type === 'finePaid') console.log(`  ${e.merchantId} fined ${e.paid}/${e.due}`);
  if (e.type === 'honestPayout') console.log(`  ${e.merchantId} compensated ${e.paid}`);
  if (e.type === 'gameFinished') console.log(`\nFinal: ${JSON.stringify(e.coins)}. Winner: ${e.winners.join(', ')}`);
}
