import { useState } from 'react';
import type { FormEvent } from 'react';
import { LIMITS } from '@black-market/shared';
import { useUi } from '../context.ts';
import { read, write } from '../hooks.ts';
import { Dialog } from '../parts/parts.tsx';
import { HowToPlay } from '../parts/HowToPlay.tsx';
import { SceneSlot } from '../parts/SceneSlot.tsx';

const NAME_KEY = 'black-market.name';
const codeFromPath = () => /^\/r\/([a-z0-9-]+)/i.exec(location.pathname)?.[1]?.toUpperCase() ?? '';

export function Home() {
  const { client, state } = useUi();
  const [invited] = useState(codeFromPath);
  const [name, setName] = useState(() => read('localStorage', NAME_KEY) ?? '');
  const [code, setCode] = useState(invited);
  const [busy, setBusy] = useState<'create' | 'join' | null>(null);
  const [problem, setProblem] = useState<{ field: 'name' | 'code' | null; text: string } | null>(null);
  const [help, setHelp] = useState(false);

  if (state.connection === 'connecting' && !busy) {
    return <main className="notice-screen"><h1>Black Market</h1><p role="status">Getting your seat back.</p></main>;
  }

  const go = async (how: 'create' | 'join') => {
    const nickname = name.trim();
    if (!nickname) return setProblem({ field: 'name', text: 'Enter a nickname first.' });
    if (how === 'join' && !code.trim()) return setProblem({ field: 'code', text: 'Enter the room code from your invite.' });
    write('localStorage', NAME_KEY, nickname);
    setProblem(null);
    setBusy(how);
    try {
      await (how === 'create' ? client.createRoom(nickname) : client.joinRoom(code.trim().toUpperCase(), nickname));
    } catch (e) {
      setProblem({ field: null, text: e instanceof Error ? e.message : 'Could not reach the port. Try again.' });
      setBusy(null);
    }
  };
  const shown = problem ?? (state.problem && !busy ? { field: null, text: state.problem } : null);

  const joinButton = <button className={invited ? 'main' : 'quiet'} disabled={busy !== null}>{busy === 'join' ? 'Joining' : `Join room${invited && code === invited ? ` ${invited}` : ''}`}</button>;
  const createButton = (
    <button type="button" className={invited ? 'quiet' : 'main'} disabled={busy !== null} onClick={() => void go('create')}>
      {busy === 'create' ? 'Opening the port' : 'Create a room'}
    </button>
  );

  return (
    <main className="home">
      <SceneSlot className="home-scene" />
      <div className="home-panel">
        <h1>Black Market</h1>
        <p className="lede">Smuggle goods through a night port. Bribe, bluff and bargain with whoever is customs officer tonight. For 3 to 6 friends.</p>
        <form className="sheet public home-form" noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); void go(invited || code ? 'join' : 'create'); }}>
          <label className="field">
            <span>Your nickname</span>
            <input value={name} maxLength={LIMITS.nicknameLength} autoComplete="nickname" enterKeyHint="go"
              aria-invalid={shown?.field === 'name'} onChange={(e) => setName(e.target.value)} />
          </label>
          {!invited && createButton}
          <div className="join-row">
            <label className="field">
              <span>Room code</span>
              <input value={code} className="code-input" autoCapitalize="characters" autoComplete="off" spellCheck={false}
                maxLength={12} aria-invalid={shown?.field === 'code'} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            </label>
            {joinButton}
          </div>
          {invited && createButton}
          {shown && <p className="form-problem" role="alert">{shown.text}</p>}
          <p className="small">When the game ends, everyone sees every deal, promise and crate. Private chats stay private.</p>
        </form>
        <button className="text-button" onClick={() => setHelp(true)}>How to play</button>
      </div>
      {help && <Dialog title="How to play" onClose={() => setHelp(false)}><HowToPlay /></Dialog>}
    </main>
  );
}

export function Closed() {
  const { client, state } = useUi();
  return (
    <main className="notice-screen">
      <h1>You are out of the room</h1>
      <p role="alert">{state.problem ?? 'The connection to the port has closed.'}</p>
      <button className="main" onClick={() => client.leave()}>Back to the start</button>
    </main>
  );
}
