import { useUi } from '../context.ts';
import type { GameView } from '@black-market/shared';
import type { Who } from '../logic/names.ts';
import { promisesToJudge } from '../logic/round.ts';

/** Written promises made to you: only you can say whether they were kept. */
export function JudgePromises({ view, who }: { view: GameView; who: Who }) {
  const { act } = useUi();
  const waiting = promisesToJudge(view);
  if (waiting.length === 0) return null;
  return (
    <section className="sheet private judge">
      <h2>Did they keep their word?</h2>
      {waiting.map(({ deal, term, termIndex }) => {
        const judge = (kept: boolean) => void act({ type: 'judgePromise', dealId: deal.id, termIndex, kept });
        return (
          <div key={`${deal.id}-${deal.round}-${termIndex}`} className="judge-row">
            <p>{who.name(term.from)} promised: “{term.promise.type === 'freeText' ? term.promise.text : ''}”{deal.round !== view.round && ` (round ${deal.round})`}</p>
            <span><button onClick={() => judge(true)}>Kept</button><button onClick={() => judge(false)}>Broken</button></span>
          </div>
        );
      })}
    </section>
  );
}
