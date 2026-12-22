import { BALANCE, PHASE_SECONDS } from '@black-market/shared';
import { Icon } from './icons.tsx';

export function HowToPlay() {
  const { officer, crateSize, startingCoins } = BALANCE;
  return (
    <div className="how-to">
      <p>Everyone starts with {startingCoins} coins. Whoever has the most at the end wins. Each round one player is the customs officer and everyone else ships a crate. The officer earns {officer.wage} coins for the round. You can always see everyone's coins, but other players' totals only update at Reveal, so spending never gives a crate away.</p>
      <ol>
        <li><b>Market.</b> Check prices and see who the officer is.</li>
        <li><b>Pack.</b> Buy up to {crateSize} goods in secret and declare one legal good. The item count is always true. What you declare can be a lie. Gems and Relics are contraband: they sell for the most, and can never be declared. Once your crate is full, you are marked ready after a few seconds.</li>
        <li><b>Deals.</b> You have {PHASE_SECONDS.deals} seconds to talk, bribe and bluff. Any two players can make a deal, and a tip about someone's crate can be false.</li>
        <li><b>Inspection.</b> The officer may open up to half the crates, rounded up.</li>
        <li><b>Reveal.</b> Whatever got through is sold, and prices move.</li>
      </ol>
      <h3>If your crate is opened</h3>
      <p>Goods you did not declare are seized, and you pay the officer {officer.finePct}% of their base value, or whatever you have left. If everything matched, the officer pays you {officer.honestPayoutPerItem} coins per item.</p>
      <h3>Three kinds of promise</h3>
      <p className="how-kind"><Icon name="seal" /><span><b>Enforced</b> terms happen automatically. Coins you promise are locked as soon as the deal is agreed.</span></p>
      <p className="how-kind"><Icon name="hand" /><span><b>The officer’s word</b> about opening a crate can be broken, but it costs them all their coins, including what they earned that round. The coins go to the port, not to whoever was betrayed.</span></p>
      <p className="how-kind"><Icon name="hand" /><span><b>Handshakes</b>, such as tips and written promises, are only words. Nothing stops anyone breaking them.</span></p>
      <h3>Paper colours</h3>
      <p>Pale blue-grey paper is public. Pink paper with a cut corner is private, and says who can read it.</p>
      <p>When the game ends, every crate, deal and promise is revealed. Private chats never are.</p>
    </div>
  );
}
