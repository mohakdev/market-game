import type { ReactNode } from 'react';
import type { DealTerm, DealView, PlayerId, TermOutcome } from '@black-market/shared';
import { describeOutcome, describeTerm, isEnforced } from '../logic/sentences.ts';
import type { Who } from '../logic/names.ts';
import { Icon } from '../parts/icons.tsx';

/** The two kinds of term never share a box, a border style, an icon or a heading. */
export function TermBox({ enforced, children }: { enforced: boolean; children: ReactNode }) {
  return (
    <div className={`terms ${enforced ? 'enforced' : 'handshake'}`}>
      <h4><Icon name={enforced ? 'seal' : 'hand'} size={18} />{enforced ? 'Enforced by the port' : 'Handshake, NOT enforced'}</h4>
      {children}
    </div>
  );
}

export function Terms({ who, terms, outcomes, parties }: {
  who: Who; terms: DealTerm[]; outcomes: (TermOutcome | null)[]; parties: readonly PlayerId[];
}) {
  return [true, false].map((enforced) => {
    const rows = terms.map((t, i) => [t, i] as const).filter(([t]) => isEnforced(t) === enforced);
    return rows.length > 0 && (
      <TermBox key={String(enforced)} enforced={enforced}>
        <ul>
          {rows.map(([t, i]) => {
            const o = describeOutcome(who, t, outcomes[i] ?? null);
            return (
              <li key={i}>
                <span>{describeTerm(who, t, parties)}</span>
                {o && <b className={`outcome ${o.tone}`}>{o.tone === 'bad' && <Icon name="close" size={14} />}{o.tone === 'good' && <Icon name="tick" size={14} />}{o.text}</b>}
              </li>
            );
          })}
        </ul>
      </TermBox>
    );
  });
}

export function DealCard({ who, deal, title, status, children }: {
  who: Who; deal: DealView; title: ReactNode; status: string; children?: ReactNode;
}) {
  return (
    <article className={`deal ${deal.status}`}>
      <header><h3>{title}</h3><span className="deal-status">{status}</span></header>
      <Terms who={who} terms={deal.terms} outcomes={deal.outcomes} parties={deal.parties} />
      {children}
    </article>
  );
}
