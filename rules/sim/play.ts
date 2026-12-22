import type { Balance, GameAction, GameState, PlayerId } from '@black-market/shared';
import {
  advancePhase, answerOffers, applyAction, bribeOffer, chooseInspection, createGame, makeRng, merchantIds,
  packOptions, shuffled, viewFor,
} from '../src/index.ts';
import type { BotStyle } from '../src/index.ts';

/** Plays one complete game between bots. Styles are matched to players by index. */
export function playGame(styles: BotStyle[], seed: number, balance?: Balance): GameState {
  const rng = makeRng(seed ^ 0x9e3779b9);
  const players = styles.map((_, i) => ({ id: `p${i}`, name: `Bot ${i}` }));
  const styleOf = (id: PlayerId) => styles[Number(id.slice(1))]!;
  let state = createGame({ players, seed, balance });
  const attempt = (id: PlayerId, action: GameAction) => {
    const result = applyAction(state, id, action);
    if (result.ok) state = result.state;
    return result.ok;
  };

  while (state.phase !== 'finished') {
    if (state.phase === 'pack') {
      for (const id of shuffled(merchantIds(state), rng)) {
        packOptions(viewFor(state, id), styleOf(id), rng).some((option) => attempt(id, option));
      }
    } else if (state.phase === 'deals') {
      for (const id of shuffled(merchantIds(state), rng)) {
        const offer = bribeOffer(viewFor(state, id), styleOf(id), rng);
        if (offer) attempt(id, offer);
      }
      for (const { id } of state.players) {
        for (const answer of answerOffers(viewFor(state, id))) attempt(id, answer);
      }
    } else if (state.phase === 'inspection') {
      const officer = state.officerId;
      for (;;) {
        const target = chooseInspection(viewFor(state, officer), styleOf(officer), rng);
        if (!target || !attempt(officer, { type: 'inspectCrate', crateOf: target })) break;
      }
    }
    state = advancePhase(state);
  }
  return state;
}
