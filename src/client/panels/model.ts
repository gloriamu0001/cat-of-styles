// The menu bar's and the panels' rules, without Phaser, so tests check them.
import type { Condition, Cue, GameState, Hint, Line, PublicContent } from '../../shared/content.ts';
import { portrait } from '../../shared/cues.ts';
import { nextHint, seenState, smellEntry } from '../../shared/engine.ts';
import { revealCues, type RevealScript } from '../../shared/reveal.ts';
import { t } from '../i18n.ts';
import type { HudButton } from './layout.ts';

/** The scenes of a night in play: the game clock ticks there, and Hint and Reveal work there. */
export const PLAY_SCENES = ['Room'];

const PANEL_BUTTONS: HudButton[] = ['notebook', 'map', 'suspects', 'settings'];

/**
 * Whether a menu button works now. `top` is the topmost running scene other than the Hud; `busy` its flag. Over a
 * panel, `below` is the paused scene under it: a button also has to work there (no Map over the title).
 */
export function menuEnabled(top: string | undefined, busy: boolean | undefined, b: HudButton, below?: string): boolean {
  const panel = PANEL_BUTTONS.includes(b);
  if (top === 'Panel') return panel && !busy && (below === undefined || menuEnabled(below, undefined, b)); // a card inside the panel (a notebook replay) blocks a swap
  if (top && PLAY_SCENES.includes(top)) return panel || !busy; // a panel pauses a card; Hint and Reveal wait for it
  if (top === 'Reveal' || top === 'Case') return panel; // the panels, to check the notebook while making the case
  if (top === 'Title') return b === 'settings';
  return false;
}

/** What a room click on the Map does: from a free room, a trip now; over a list or scene, or elsewhere, nothing (the Map is for looking). */
export const mapTrip = (from: string | undefined, busy: boolean | undefined): 'now' | undefined =>
  from === 'Room' && !busy ? 'now' : undefined;

/** The scene a new panel sits on: from inside a panel, the one already below it. */
export const panelBelow = (fromKey: string, openBelow: string | undefined): string => (fromKey === 'Panel' && openBelow ? openBelow : fromKey);

/**
 * What a language switch in Settings does to the scene below. Case redraws in place: a restart would clear the
 * answers and turn the Verdict back into questions (a second try). The reveal and a busy scene redraw themselves.
 */
export const afterLanguage = (below: string, wasBusy: boolean | undefined): 'restart' | 'redraw' | undefined =>
  below === 'Case' ? 'redraw' : below === 'Reveal' || wasBusy ? undefined : 'restart';

/** Before act 4, Solve is greyed (step 4.1). */
export const solveGreyed = (s: GameState): boolean => s.act < 4;

/** What Poirot says on Hint: the first stuck point (soft, firm, then its reason); with nothing stuck, that the cat is doing well. */
export function hintCue(pub: PublicContent, s: GameState): Cue {
  const h = nextHint(pub, s, 0);
  // The id `<hint>-<level>` (or `hint-none`) names the voice file voices/<id>.mp3.
  const [id, text] = h ? [`${h.id}-${h.level}`, pub.hints.find((x) => x.id === h.id)![h.level]!] : ['hint-none', t('Continue, mon chat. You are doing well.')];
  return { kind: 'speech', id, speaker: 'poirot', text, image: portrait('poirot'), wait: true };
}

/** The reveal's cues for this notebook, or undefined when the file does not load (offline). */
export async function revealOrError(load: () => Promise<RevealScript>, s: GameState): Promise<Cue[] | undefined> {
  const script = await load().catch(() => undefined);
  return script && revealCues(script, s);
}

/** The people with a notebook page: every character but Emily (she is dead), in content order. */
export const notebookPeople = (pub: PublicContent): string[] => pub.characters.map((c) => c.id).filter((id) => id !== 'emily');

/**
 * The notebook's slots, one per core item in content order: its close-up once found, and which find is the newest.
 */
export function notebookSlots(pub: PublicContent, s: GameState): { id: string; image?: string; newest: boolean }[] {
  const newest = s.notebook.findLast((id) => pub.evidence.some((e) => e.id === id));
  return pub.evidence.filter((e) => e.tier === 'core').map((e) => ({
    id: e.id,
    ...(s.notebook.includes(e.id) ? { image: seenState(e, s)?.image ?? `images/evidence/${e.id}.png` } : {}),
    newest: e.id === newest,
  }));
}

/** The cat has met a person once it heard a line of theirs, a scene in which they speak, or smelled them (decision 9). */
export const met = (pub: PublicContent, s: GameState, id: string): boolean =>
  heardBy(pub, s, id).length > 0 || pub.scenes.some((sc) => s.notebook.includes(sc.id) && sc.beats.some((b) => b.speaker === id))
  || s.notebook.some((n) => smellEntry(pub, n)?.person === id);

/** A person's lines in the notebook, in finding order. */
export const heardBy = (pub: PublicContent, s: GameState, id: string): Line[] =>
  s.notebook.flatMap((n) => pub.lines.filter((l) => l.id === n && l.speaker === id));

/** The evidence a hint is about: each item its condition waits to see found (`not: { found }`). */
export function hintTargets(pub: PublicContent, h: Hint): string[] {
  const out: string[] = [];
  const walk = (c: Condition, neg: boolean) => {
    if ('not' in c) return walk(c.not, !neg);
    if ('all' in c) c.all.forEach((x) => walk(x, neg));
    if ('any' in c) c.any.forEach((x) => walk(x, neg));
    if ('found' in c && neg && pub.evidence.some((e) => e.id === c.found)) out.push(c.found);
  };
  walk(h.when, false);
  return out;
}

/**
 * The things a hint points at (spec: Hint, Cues): the items of every hint heard past its soft level ("Ask again for a
 * clearer one") that are not found yet. The room glows them steadily until the cat uses them.
 */
export function pointedAt(pub: PublicContent, s: GameState): string[] {
  const asked = pub.hints.filter((h) => s.hintsUsed.some((u) => u === `${h.id}:firm` || u === `${h.id}:reason`));
  return [...new Set(asked.flatMap((h) => hintTargets(pub, h)))].filter((id) => !s.notebook.includes(id));
}
