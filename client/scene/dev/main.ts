/** Sandbox: a real bot game from the rules engine, plus a button for every animation. Not part of the game. */
import {
  advancePhase, answerOffers, applyAction, bribeOffer, casualBot, chooseInspection, createGame, inspectionsAllowed,
  makeRng, merchantIds, packOptions, viewFor,
} from '@black-market/rules';
import type { GameAction, GameState, Good, LegalGood, PlayerId } from '@black-market/shared';
import type { PortScene } from '../../contract.ts';
import { createScene } from '../index.ts';

const NAMES = ['Marisol', 'Teo', 'Bartholomew K', 'Ines', 'Okonkwo', 'Wren'];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const frame = $('frame');

let scene: PortScene | null = null;
let game: GameState | null = null;
let seed = 7;
let rng = makeRng(seed);
let playing: ReturnType<typeof setTimeout> | undefined;
let loading = 0;

const say = (text: string) => {
  $('events').textContent = `${text}\n${$('events').textContent}`.slice(0, 4000);
};
const styles = new Map<PlayerId, ReturnType<typeof casualBot>>();
const styleOf = (id: PlayerId) => styles.get(id) ?? styles.set(id, casualBot(rng)).get(id)!;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function show() {
  scene?.update(game && viewFor(game, 'p0'));
  scene?.setPickable(game && game.phase === 'inspection' && game.opened.length < inspectionsAllowed(game)
    ? Object.keys(game.crates).filter((id) => !game!.opened.includes(id)) : []);
  $('status').textContent = game
    ? `Round ${game.round} of ${game.totalRounds}, ${game.phase}. Officer: ${game.players.find((p) => p.id === game!.officerId)!.name}`
    : 'Lobby';
}

function attempt(id: PlayerId, action: GameAction) {
  if (!game) return false;
  const result = applyAction(game, id, action);
  if (result.ok) game = result.state;
  return result.ok;
}

function fresh() {
  seed += 1;
  rng = makeRng(seed);
  styles.clear();
  const n = Number($<HTMLSelectElement>('players').value);
  game = createGame({ players: NAMES.slice(0, n).map((name, i) => ({ id: `p${i}`, name })), seed });
}

/** One visible beat of a bot game. Returns the pause before the next, in ms. */
function beat(): number {
  if (!game) { fresh(); return 2200; }
  const unready = merchantIds(game).find((id) => !game!.ready.includes(id));
  if (game.phase === 'pack' && unready) {
    packOptions(viewFor(game, unready), styleOf(unready), rng).some((option) => attempt(unready, option));
    attempt(unready, { type: 'setReady', ready: true });
    return 500;
  }
  if (game.phase === 'deals') {
    const next = merchantIds(game).find((id) => !game!.deals.some((d) => d.round === game!.round && d.parties.includes(id)));
    const offer = next && bribeOffer(viewFor(game, next), styleOf(next), rng);
    if (offer && attempt(next!, offer)) {
      for (const { id } of game.players) for (const answer of answerOffers(viewFor(game, id))) attempt(id, answer);
      return 1100;
    }
  }
  if (game.phase === 'inspection') {
    const target = chooseInspection(viewFor(game, game.officerId), styleOf(game.officerId), rng);
    if (target && attempt(game.officerId, { type: 'inspectCrate', crateOf: target })) return 3600;
  }
  game = advancePhase(game);
  return { market: 2300, pack: 1500, deals: 2800, inspection: 1400, reveal: 3600, finished: 7000 }[game.phase];
}

function stop() {
  clearTimeout(playing);
  playing = undefined;
  $('play').textContent = 'Play';
}

function run() {
  if (game?.phase === 'finished') { stop(); return; }
  const pause = beat();
  show();
  playing = setTimeout(run, pause);
}

// ------------------------------------------------------- one-animation clips

const CARGO: { items: Good[]; declared: LegalGood }[] = [
  { items: ['tea', 'tea', 'gems', 'relics', 'tea'], declared: 'tea' },
  { items: ['cloth', 'cloth', 'cloth', 'cloth'], declared: 'cloth' },
  { items: ['spice', 'spice', 'spice'], declared: 'spice' },
  { items: ['tea', 'cloth'], declared: 'tea' },
  { items: ['spice', 'spice', 'spice', 'spice', 'spice'], declared: 'spice' },
];

/** A scripted game taken to the start of `phase`. The first merchant smuggles, the second is honest. */
function stageAt(phase: GameState['phase'], round = 1) {
  fresh();
  while (game!.round < round) game = advancePhase(game!);
  while (game!.phase !== phase) {
    if (game!.phase === 'pack') merchantIds(game!).forEach((id, i) => attempt(id, { type: 'packCrate', ...CARGO[i]! }));
    game = advancePhase(game!);
  }
}

const inspect = (nth: number) => attempt(game!.officerId, { type: 'inspectCrate', crateOf: merchantIds(game!)[nth]! });

async function clip(setUp: () => void, act: () => void) {
  stop();
  scene?.update(null);
  setUp();
  show();
  await wait(350);
  act();
  show();
}
const next = () => { game = advancePhase(game!); };

const CLIPS: Record<string, () => Promise<void>> = {
  'Officer walks': () => clip(() => stageAt('reveal'), next),
  Packing: () => clip(() => stageAt('market'), next),
  'Crates ride': () => clip(() => stageAt('pack'), () => {
    merchantIds(game!).forEach((id, i) => attempt(id, { type: 'packCrate', ...CARGO[i]! }));
    next();
  }),
  'Deal spark': () => clip(() => stageAt('deals'), () => {
    const [a, b] = merchantIds(game!);
    attempt(a!, { type: 'offerDeal', to: b!, terms: [{ kind: 'coinsNow', from: a!, amount: 2 }] });
    const deal = game!.deals.at(-1)!;
    attempt(b!, { type: 'acceptDeal', dealId: deal.id, version: deal.version });
  }),
  'Officer picks': () => clip(() => stageAt('deals'), next),
  'Open: smuggler': () => clip(() => stageAt('inspection'), () => inspect(0)),
  'Open: honest': () => clip(() => stageAt('inspection'), () => inspect(1)),
  'Open two at once': () => clip(() => stageAt('inspection'), () => { inspect(0); show(); inspect(1); }),
  'Ship out and coins': () => clip(() => { stageAt('inspection'); inspect(0); }, next),
  Winners: () => clip(() => { stageAt('reveal', game?.totalRounds ?? 4); while (game!.round < game!.totalRounds) next(); while (game!.phase !== 'reveal') next(); }, next),
};

const SIZES: Record<string, [string, string]> = {
  'Laptop 1200x480': ['1200px', '480px'], 'Laptop 900x420': ['900px', '420px'], 'Phone 390x220': ['390px', '220px'],
  'Phone 360x200': ['360px', '200px'], 'Tall 390x560': ['390px', '560px'], 'Fill': ['100%', '480px'],
};

function button(into: string, label: string, run: () => void) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = run;
  $(into).append(b);
}
for (const [label, run] of Object.entries(CLIPS)) button('clips', label, () => void run());
for (const [label, [w, h]] of Object.entries(SIZES)) {
  button('sizes', label, () => { frame.style.width = w; frame.style.height = h; });
}

async function load() {
  const turn = ++loading;
  scene?.destroy();
  scene = null;
  try {
    const made = await createScene(frame, {
      reducedMotion: $<HTMLInputElement>('calm').checked,
      onPickPlayer: (id) => {
        say(`picked ${id}`);
        if (game?.phase === 'inspection' && attempt(game.officerId, { type: 'inspectCrate', crateOf: id })) show();
      },
      onCrateRevealed: (id) => say(`revealed ${id}`),
    });
    if (turn !== loading) { made.destroy(); return; }
    scene = made;
    scene.setMuted($<HTMLInputElement>('mute').checked);
    show();
  } catch (error) {
    say(`Scene unavailable: ${String(error)}`);
  }
}

$('play').onclick = () => {
  if (playing) { stop(); return; }
  if (game?.phase === 'finished') { scene?.update(null); fresh(); show(); }
  $('play').textContent = 'Pause';
  run();
};
$('step').onclick = () => { stop(); beat(); show(); };
$('phase').onclick = () => {
  stop();
  const from = game && `${game.round}${game.phase}`;
  do beat(); while (game && `${game.round}${game.phase}` === from && game.phase !== 'finished');
  show();
};
$('new').onclick = () => { stop(); scene?.update(null); fresh(); show(); };
$('idle').onclick = () => { stop(); game = null; show(); };
$('rejoin').onclick = () => void load();
$('calm').onchange = () => void load();
$('mute').onchange = () => scene?.setMuted($<HTMLInputElement>('mute').checked);
$('players').onchange = () => $('new').click();

Object.assign(window, { sandbox: { clips: CLIPS, load, get scene() { return scene; }, get game() { return game; }, show } });
void load();
