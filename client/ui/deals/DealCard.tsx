import type { ReactNode } from 'react';
import type { DealTerm, DealView, PlayerId, TermOutcome } from '@black-market/shared';
import { TERM_KINDS, describeOutcome, describeTerm, kindOf } from '../logic/sentences.ts';
import type { TermKind } from '../logic/sentences.ts';
import type { Who } from '../logic/names.ts';
import { Icon } from '../parts/icons.tsx';

const HEADINGS: Record<TermKind, string> = {
  enforced: 'Enforced by the port',
  staked: 'Officer’s word: break it, lose all coins',
  handshake: 'Handshake, NOT enforced',
};

/** The kinds of term never share a box, a border style, an icon or a heading. */
export function TermBox({ kind, children }: { kind: TermKind; children: ReactNode }) {
  return (
    <div className={`terms ${kind}`}>
      <h4><Icon name={kind === 'enforced' ? 'seal' : 'hand'} size={18} />{HEADINGS[kind]}</h4>
      {children}
    </div>
  );
}

export function Terms({ who, terms, outcomes, parties }: {
  who: Who; terms: DealTerm[]; outcomes: (TermOutcome | null)[]; parties: readonly PlayerId[];
}) {
  return TERM_KINDS.map((kind) => {
    const rows = terms.map((t, i) => [t, i] as const).filter(([t]) => kindOf(t) === kind);
    return rows.length > 0 && (
      <TermBox key={kind} kind={kind}>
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
