/**
 * Dev only: the real UI on the mock client. Open /ui/dev/ and use the Demo button, or set the URL:
 * ?phase=deals&role=officer&players=6&seed=3&round=2&still=1&chat=1&offers=1&noscene=1&box=1
 */
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Phase } from '@black-market/shared';
import type { CreateScene } from '../../contract.ts';
import { App } from '../App.tsx';
import { MockClient } from '../mock/client.ts';
import './dev.css';

const PHASES: Phase[] = ['market', 'pack', 'deals', 'inspection', 'reveal', 'finished'];
const q = new URLSearchParams(location.search);
const client = new MockClient();
Object.assign(window, { mock: client });

const scenes = import.meta.glob<{ createScene?: CreateScene }>('../../scene/index.ts');
const load = Object.values(scenes)[0];
/** ?box=1 stands in for the scene, to check the layout without it. */
const boxScene: CreateScene = async (host) => {
  host.style.background = 'repeating-linear-gradient(153deg, #16304f 0 30px, #1a3a5e 30px 60px)';
  return { update() {}, setPickable() {}, setMuted() {}, destroy() {} };
};
const createScene = q.has('box') ? boxScene : q.has('noscene') || !load ? null : (await load().catch(() => ({ createScene: undefined }))).createScene ?? null;

client.still = q.has('still');
client.paused = q.has('still');
const first = q.get('phase') as Phase | null;
if (first) {
  client.jump({
    phase: first, role: q.get('role') === 'officer' ? 'officer' : 'merchant',
    players: Number(q.get('players') ?? 5), seed: Number(q.get('seed') ?? 3), round: Number(q.get('round') ?? 1),
  });
  if (q.has('chat')) client.chatter();
  if (q.has('offers')) client.demoDeals();
}

function Controls() {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<'officer' | 'merchant'>('merchant');
  const [players, setPlayers] = useState(5);
  const [paused, setPaused] = useState(client.paused);
  if (!open) return <button className="dev-open" onClick={() => setOpen(true)}>Demo</button>;
  return (
    <div className="dev-panel">
      <button onClick={() => setOpen(false)}>Close demo controls</button>
      <label>Players <select value={players} onChange={(e) => setPlayers(Number(e.target.value))}>{[3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}</select></label>
      <label>You are <select value={role} onChange={(e) => setRole(e.target.value as 'officer')}><option>merchant</option><option>officer</option></select></label>
      {PHASES.map((phase) => <button key={phase} onClick={() => client.jump({ phase, role, players, seed: Math.floor(Math.random() * 1e5) })}>Go to {phase}</button>)}
      <button onClick={() => client.skip()}>Next phase</button>
      <button onClick={() => { client.setPaused(!paused); setPaused(!paused); }}>{paused ? 'Start clock' : 'Pause clock'}</button>
      <button onClick={() => client.demoDeals()}>Send me offers</button>
      <button onClick={() => client.getState().view && client.chatter()}>Bot chatter</button>
      <button onClick={() => client.notice('Otto took a seat')}>Notice</button>
      <button onClick={() => client.connection('reconnecting')}>Drop connection</button>
      <button onClick={() => client.connection('online')}>Reconnect</button>
      <button onClick={() => client.connection('closed', 'The host removed you from the room.')}>Close room</button>
      <button onClick={() => client.leave()}>Home</button>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><App client={client} createScene={createScene} />{!q.has('still') && <Controls />}</StrictMode>,
);
