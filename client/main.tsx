import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { CreateScene } from './contract.ts';
import { NetClient } from './net/client.ts';
import { colyseusLink } from './net/link.ts';
import { App } from './ui/App.tsx';

// In development Vite serves the page and the game server runs beside it. In production they are one server.
const endpoint = import.meta.env.DEV ? `http://${location.hostname}:2567` : location.origin;

const client = new NetClient(colyseusLink(endpoint), (code) => {
  history.replaceState(null, '', code ? `/r/${code}` : '/');
});

const linkedRoom = /^\/r\/([A-Za-z]+)\/?$/.exec(location.pathname)?.[1];
if (linkedRoom) void client.resume(linkedRoom);

addEventListener('online', client.retryNow);
document.addEventListener('visibilitychange', () => { if (!document.hidden) client.retryNow(); });

// The scene is the heaviest part, so the panels appear first.
const createScene: CreateScene = async (host, options) =>
  (await import('./scene/index.ts')).createScene(host, options);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App client={client} createScene={createScene} />
  </StrictMode>,
);
