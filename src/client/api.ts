// The game engine runs here in the browser; the night is saved in localStorage.
import type { Action, GameState, Outcome, PublicContent } from '../shared/content.ts';
import { url } from './assets.ts';
import { addStrings, LANGS } from './i18n.ts';
import type { RevealScript } from '../shared/reveal.ts';
import { actions, apply, newGame, poirotBusy } from '../shared/engine.ts';
import intro from '../../content/public/intro.json';
import areas from '../../content/public/areas.json';
import evidence from '../../content/public/evidence.json';
import lines from '../../content/public/lines.json';
import scenes from '../../content/public/scenes.json';
import beats from '../../content/public/beats.json';
import acts from '../../content/public/acts.json';
import hints from '../../content/public/hints.json';
import characters from '../../content/public/characters.json';
import events from '../../content/public/events.json';
import cues from '../../content/public/cues.json';
import timeline from '../../content/public/timeline.json';
import { holdBack } from './panels/notebookModel.ts';

/** A state reply: `saved` is true once a night exists in the save. */
export type Reply = Outcome & { saved: boolean };

export const SAVE_KEY = 'cat-of-styles:save:v1';
const pub = { intro, areas, evidence, lines, scenes, beats, acts, hints, characters, events, cues, timeline } as unknown as PublicContent;

let last: GameState | undefined;
/** The state from the newest reply, for the game clock (src/client/pace.ts) and the room. */
export const latestState = () => last;

if (import.meta.env.DEV) {
  (globalThis as any).__cat = { state: () => last, actions: () => actions(pub, last!, { coreOnly: true }) };
}

/** The check load() makes on a stored save: enough shape to start from. */
export const looksLikeState = (s: any): s is GameState =>
  typeof s?.area === 'string' && Array.isArray(s.notebook) && typeof s.act === 'number';

/** A save from before stage 8 (version 1) had Poirot always beside the cat: keep it so, unless he may not stand there now
 * (a door he needs, or a scene waiting): then he waits in the hall. A save with the old unread list ("the cat reads",
 * 2026-12-18) moves those documents into the notebook as found. */
export function migrate(s: any): GameState {
  const { unread, ...rest } = s;
  const notebook: string[] = [...rest.notebook, ...(Array.isArray(unread) ? unread.filter((id: string) => !rest.notebook.includes(id)) : [])];
  if (rest.version === 2) return { ...rest, notebook };
  return { ...rest, notebook, version: 2, poirot: typeof rest.poirot === 'string' ? rest.poirot : poirotBusy(pub, rest) ? 'A01' : rest.area };
}

function load(): GameState | undefined {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    const s = raw ? JSON.parse(raw) : undefined;
    return looksLikeState(s) ? migrate(s) : undefined;
  } catch { return undefined; } // corrupt save or storage refused: start a new game
}

function save(s: GameState): void {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch { /* storage refused: the night stays in memory */ }
}

// Ask the browser to keep the save when it clears storage (Safari after 7 days unused). Once, at the first tap; old browsers lack it.
if (typeof addEventListener === 'function') {
  addEventListener('pointerdown', () => { navigator.storage?.persist?.().catch(() => {}); }, { once: true });
}

export function resetSave(): void {
  last = undefined;
  try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing to remove */ }
}

// node:util is not in the browser; actions are plain JSON, so a recursive compare is enough.
const same = (x: unknown, y: unknown): boolean => x === y || (typeof x === 'object' && typeof y === 'object' && x !== null && y !== null
  && Object.keys(x).length === Object.keys(y).length && Object.keys(x).every((k) => same((x as any)[k], (y as any)[k])));

export const getContent = async () => pub;

export async function getState(): Promise<Reply> {
  last ??= load();
  const saved = last !== undefined;
  last ??= newGame(pub, Date.now(), { sessionMinutes: 60 });
  return { state: last, added: [], events: [], saved };
}

export async function newNight(sessionMinutes: 60 | 90 | 120 = 60): Promise<Reply> {
  last = newGame(pub, Date.now(), { sessionMinutes });
  save(last);
  return { state: last, added: [], events: [], saved: true };
}

/**
 * Applies one core action (the meow included), a hint, or any show Poirot can make here; any other action is refused
 * with 409 as the old server did. A meow while Poirot is busy comes back unchanged with `refused` (decision 15).
 */
export async function act(a: Action): Promise<Reply> {
  const s = last ?? (await getState()).state;
  // A meow is always accepted: with Poirot here nothing changes, and when he is busy it comes back refused.
  const ok = a.type === 'hint' || a.type === 'call' || (a.type === 'show' ? actions(pub, s) : actions(pub, s, { coreOnly: true })).some((x) => same(x, a));
  if (!ok) throw new Error('/action: 409');
  const out = apply(pub, s, a, Date.now());
  holdBack(out.added); // shown in the notebook once played (entry.ts)
  last = out.state;
  save(last);
  return { ...out, saved: true };
}

/** Saves the player's case (step 4.1); with `ending` set the night is over, and the title offers "Play again". */
export async function accuse(accusation: GameState['accusation']): Promise<void> {
  last = { ...(last ?? (await getState()).state), accusation };
  save(last);
}

/** Moves the current act's start later by `ms` and saves: an open panel pauses the game, its act clock too (spec 7.1). No night: nothing. */
export function shiftClock(ms: number): void {
  if (!last || last.actStartedAt[last.act] === undefined) return;
  last.actStartedAt[last.act] += ms;
  save(last);
}

/** Fetched only when the player presses Reveal; the file is not in the asset manifest. */
export async function loadReveal(): Promise<RevealScript> {
  const res = await fetch(url('reveal/reveal.json'));
  if (!res.ok) throw new Error(`reveal/reveal.json: ${res.status}`);
  const script: RevealScript = await res.json();
  // Every language, not only the current one: a switch in Settings during the reveal then still finds its texts.
  await Promise.all(LANGS.filter((l) => l.id !== 'en').map(async ({ id }) => {
    try { // a failed translation fetch keeps English silently
      const tr = await fetch(url(`reveal/i18n/${id}.json`));
      if (tr.ok) addStrings(id, await tr.json());
    } catch { /* English */ }
  }));
  return script;
}
