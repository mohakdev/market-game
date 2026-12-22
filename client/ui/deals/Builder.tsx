import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { LIMITS } from '@black-market/shared';
import type { DealTerm, PlayerId } from '@black-market/shared';
import { useGame } from '../context.ts';
import { TERM_CHOICES, bribeStarter, canAdd, crateOwners, isStale, newTerm } from '../logic/draft.ts';
import type { DealDraft } from '../logic/draft.ts';
import { TERM_KINDS, commitmentText, kindOf, otherOf } from '../logic/sentences.ts';
import type { TermKind } from '../logic/sentences.ts';
import { object, owner, subject, verb } from '../logic/names.ts';
import { Icon } from '../parts/icons.tsx';
import { PlayerTag, PrivateSheet } from '../parts/parts.tsx';
import { TermBox } from './DealCard.tsx';

export function Builder({ draft, setDraft }: { draft: DealDraft; setDraft: (d: DealDraft | null) => void }) {
  const { view, who } = useGame();
  const { to, terms } = draft;
  const [adding, setAdding] = useState(terms.length === 0);
  const setTerms = (next: DealTerm[]) => setDraft({ ...draft, terms: next });
  const top = useRef<HTMLElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ block: 'start' }); }, []);
  const full = terms.length >= LIMITS.termsPerDeal;
  const starter = terms.length === 0 ? bribeStarter(view, to) : null;
  const row = (term: DealTerm, i: number) => (
    <li key={i} className="term-edit">
      <TermSentence term={term} to={to} onChange={(t) => setTerms(terms.map((old, j) => (j === i ? t : old)))} />
      <button className="icon-button" aria-label="Remove this term" onClick={() => setTerms(terms.filter((_, j) => j !== i))}><Icon name="close" size={18} /></button>
    </li>
  );
  const group = (kind: TermKind) => {
    const rows = terms.map((t, i) => [t, i] as const).filter(([t]) => kindOf(t) === kind);
    return rows.length > 0 && <TermBox key={kind} kind={kind}><ul>{rows.map(([t, i]) => row(t, i))}</ul></TermBox>;
  };
  const choices = (kind: TermKind) => {
    const possible = TERM_CHOICES.filter((c) => c.kind === kind && canAdd(view, to, c.choice));
    return possible.length > 0 && (
      <TermBox key={kind} kind={kind}>
        <div className="choices">
          {possible.map((c) => (
            <button key={c.choice} onClick={() => { setTerms([...terms, newTerm(view, to, c.choice)]); setAdding(false); }}>{c.label}</button>
          ))}
        </div>
      </TermBox>
    );
  };

  return (
    <PrivateSheet className="builder" who={`Only you and ${who.name(to)} will see these terms`}>
      <header className="builder-head" ref={top}>
        <h3>{draft.counters ? 'Counter-offer to' : 'Offer to'} <PlayerTag id={to} /></h3>
      </header>
      {isStale(view, draft) && <p className="form-problem" role="alert">The offer you are answering has changed or gone. Cancel, then check the latest offer.</p>}
      {TERM_KINDS.map(group)}
      {starter && (
        <button className="starter" onClick={() => { setTerms(starter); setAdding(false); }}>
          {view.officerId === view.you ? `Ask ${who.name(to)} to pay if you leave their crate shut` : 'Pay the officer if your crate stays shut'}
        </button>
      )}
      {adding && !full
        ? <div className="add-terms">{TERM_KINDS.map(choices)}</div>
        : <button className="quiet add-term" disabled={full} onClick={() => setAdding(true)}>{full ? `${LIMITS.termsPerDeal} terms is the limit` : 'Add another term'}</button>}
      {terms.length > 0 && <p className="commitment"><Icon name="lock" size={18} />{commitmentText(terms, view.you)}</p>}
    </PrivateSheet>
  );
}

/** One term as a sentence whose variable parts are controls. */
function TermSentence({ term, to, onChange }: { term: DealTerm; to: PlayerId; onChange: (t: DealTerm) => void }) {
  const { view, who } = useGame();
  const pair = [view.you, to];
  const other = otherOf(pair, term.from);
  const from = (allowed: PlayerId[] = pair) => allowed.length > 1
    ? <Pick label="Who gives this" value={term.from} options={allowed.map((id) => [id, subject(who, id)])} onChange={(id) => onChange({ ...term, from: id })} />
    : <b>{subject(who, term.from)}</b>;
  const crate = (value: PlayerId, set: (id: PlayerId) => void) => (
    <Pick label="Whose crate" value={value} options={crateOwners(view).map((id) => [id, `${owner(who, id)} crate`])} onChange={set} />
  );
  const s = (base: string) => verb(who, term.from, base);

  let body: ReactNode;
  switch (term.kind) {
    case 'coinsNow':
      body = <>{from()} {s('pay')} {object(who, other)} <Amount label="Coins" value={term.amount} max={LIMITS.maxCoinsPerTerm} onChange={(amount) => onChange({ ...term, amount })} /> coins now</>;
      break;
    case 'coinsIf':
      body = <>{from()} {s('pay')} {object(who, other)} <Amount label="Coins" value={term.amount} max={LIMITS.maxCoinsPerTerm} onChange={(amount) => onChange({ ...term, amount })} /> coins if {crate(term.crateOf, (crateOf) => onChange({ ...term, crateOf }))}{' '}
        <Pick label="What must happen" value={term.condition} options={[['notInspected', 'stays shut'], ['inspected', 'is opened']]} onChange={(condition) => onChange({ ...term, condition })} /></>;
      break;
    case 'salesShare':
      body = <>{from(pair.filter((id) => crateOwners(view).includes(id)))} {s('give')} {object(who, other)} <Amount label="Percent" value={term.percent} max={100} step={5} onChange={(percent) => onChange({ ...term, percent })} /> % of this round’s sales</>;
      break;
    case 'handshake': {
      const p = term.promise;
      if (p.type === 'freeText') {
        body = <>{from()} {s('promise')}
          <input className="promise-text" value={p.text} maxLength={LIMITS.promiseLength} aria-label="The promise" placeholder="For example: I will split my fines with you"
            onChange={(e) => onChange({ ...term, promise: { type: 'freeText', text: e.target.value } })} /></>;
      } else if (p.type === 'willInspect' || p.type === 'wontInspect') {
        body = <><b>{subject(who, term.from)}</b> {s('promise')}{' '}
          <Pick label="Promise" value={p.type} options={[['wontInspect', 'not to open'], ['willInspect', 'to open']]} onChange={(type) => onChange({ ...term, promise: { ...p, type } })} />{' '}
          {crate(p.crateOf, (crateOf) => onChange({ ...term, promise: { ...p, crateOf } }))}</>;
      } else {
        body = <>{from()} {s('say')} {crate(p.crateOf, (crateOf) => onChange({ ...term, promise: { ...p, crateOf } }))}{' '}
          <Pick label="Claim" value={p.type} options={[['crateHasContraband', 'has contraband in it'], ['crateHonest', 'is honest']]} onChange={(type) => onChange({ ...term, promise: { ...p, type } })} /></>;
      }
    }
  }
  return <div className="sentence">{body}</div>;
}

function Pick<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: (readonly [T, string])[]; onChange: (v: T) => void;
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  );
}

function Amount({ label, value, max, step = 1, onChange }: { label: string; value: number; max: number; step?: number; onChange: (n: number) => void }) {
  const set = (n: number) => onChange(Math.min(max, Math.max(0, Math.floor(n) || 0)));
  return (
    <span className="amount">
      <button type="button" aria-label={`Less, ${label.toLowerCase()}`} disabled={value <= 1} onClick={() => set(Math.max(1, value - step))}>−</button>
      <input aria-label={label} inputMode="numeric" value={value || ''} onFocus={(e) => e.target.select()}
        onChange={(e) => set(Number(e.target.value.replace(/\D/g, '')))} />
      <button type="button" aria-label={`More, ${label.toLowerCase()}`} disabled={value >= max} onClick={() => set(value + step)}>+</button>
    </span>
  );
}
