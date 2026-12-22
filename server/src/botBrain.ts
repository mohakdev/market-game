import { answerOffers, bribeOffer, casualBot, chooseInspection, packOptions } from '@black-market/rules';
import type { BotStyle, Rng } from '@black-market/rules';
import { CRATE_OPEN_MS } from '@black-market/shared';
import type { GameAction, GameView } from '@black-market/shared';

export type StepKind = 'pack' | 'offer' | 'answer' | 'inspect' | 'ready';
export interface Step {
  kind: StepKind;
  delayMs: number;
}

/** Tries one action and says whether the rules allowed it. */
type Attempt = (action: GameAction) => boolean;

/** Careful with someone else's coins: never smuggles, never bribes. */
const STAND_IN_STYLE: BotStyle = { merchant: 'honest', officer: 'selective', bribes: false };

/** Decides what a bot does next. It only ever sees its own GameView. */
export class BotBrain {
  readonly standIn: boolean;
  private style: BotStyle;
  private rng: Rng;
  private packedRound = 0;
  private offeredRound = 0;
  private inspectedRound = 0;

  constructor(standIn: boolean, rng: Rng) {
    this.standIn = standIn;
    this.rng = rng;
    this.style = standIn ? STAND_IN_STYLE : casualBot(rng);
  }

  /**
   * Everything it is getting round to. In Deals, answering runs beside the rest: ready marks are
   * public, so an offer that delayed one would give the secret away.
   */
  steps(view: GameView): Step[] {
    const steps: (Step | null)[] = [this.next(view)];
    if (view.phase === 'deals' && !this.standIn && answerOffers(view).length > 0) {
      steps.push({ kind: 'answer', delayMs: 800 + this.rng() * 1_100 });
    }
    return steps.filter((s) => s !== null);
  }

  /** The next thing to do, or null to wait. */
  private next(view: GameView): Step | null {
    const me = view.players.find((p) => p.id === view.you)!;
    const officer = view.officerId === view.you;
    const step = (kind: StepKind, min: number, max: number): Step =>
      ({ kind, delayMs: min + this.rng() * (max - min) });
    const readyIn = (min: number, max: number) => (me.ready ? null : step('ready', min, max));

    switch (view.phase) {
      case 'market': return readyIn(1_200, 4_000);
      case 'pack':
        if (officer) return null;
        // A stand-in keeps whatever the person already packed.
        if (this.packedRound !== view.round && !(this.standIn && me.crate)) return step('pack', 3_000, 9_000);
        return readyIn(500, 1_500);
      case 'deals':
        if (!this.standIn && !officer && this.offeredRound !== view.round) return step('offer', 2_000, 7_000);
        return readyIn(1_000, 2_500);
      case 'inspection': {
        if (!officer) return null;
        if (this.inspectedRound === view.round) return readyIn(500, 1_000);
        const first = !view.players.some((p) => p.crate?.opened);
        return first ? step('inspect', 2_000, 4_000) : step('inspect', CRATE_OPEN_MS + 500, CRATE_OPEN_MS + 1_500);
      }
      case 'reveal': return readyIn(3_000, 6_000);
      case 'finished': return null;
    }
  }

  perform(kind: StepKind, view: GameView, attempt: Attempt): void {
    switch (kind) {
      case 'ready':
        attempt({ type: 'setReady', ready: true });
        return;
      case 'pack':
        this.packedRound = view.round;
        packOptions(view, this.style, this.rng).some(attempt);
        return;
      case 'offer': {
        this.offeredRound = view.round;
        const offer = bribeOffer(view, this.style, this.rng);
        if (offer) attempt(offer);
        return;
      }
      case 'answer': {
        const answer = answerOffers(view)[0];
        if (!answer || attempt(answer)) return;
        // It wanted the deal but cannot pay its side.
        if (answer.type === 'acceptDeal') attempt({ ...answer, type: 'rejectDeal' });
        return;
      }
      case 'inspect': {
        const target = chooseInspection(this.standIn ? hidePromisedCrates(view) : view, this.style, this.rng);
        if (!target || !attempt({ type: 'inspectCrate', crateOf: target })) this.inspectedRound = view.round;
        return;
      }
    }
  }
}

/** A stand-in must not break a promise the person made, so those crates are left out of the choice. */
function hidePromisedCrates(view: GameView): GameView {
  const promised = new Set(
    view.deals
      .filter((d) => d.round === view.round && d.status === 'accepted')
      .flatMap((d) => d.terms)
      .flatMap((t) =>
        t.kind === 'handshake' && t.from === view.you && t.promise.type === 'wontInspect' ? [t.promise.crateOf] : []),
  );
  return {
    ...view,
    players: view.players.map((p) => (promised.has(p.id) && !p.crate?.opened ? { ...p, crate: null } : p)),
  };
}
