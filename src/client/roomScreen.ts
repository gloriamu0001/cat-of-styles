// Pure helpers for the room screen (src/client/scenes/Room.ts), kept free of Phaser so tests can check them.
import type { Condition, Cue, GameState, Outcome, PublicContent } from '../shared/content.ts';
import { actions, characterArea, current, evaluate, smellEntry, topicsFor } from '../shared/engine.ts';
import { latestState } from './api.ts';
import { t } from './i18n.ts';
import { layoutFor } from './rooms.ts';

/**
 * The pictures and changing pictures of room `area` and the rooms it connects to, once each: what Room.preload waits for.
 * The rest load in the background once a room is drawn (main.ts). `area` null, or no state yet: every room. `alone`: room
 * `area` only, without its neighbours (a phone, whose slow line should not wait for rooms the cat is not in).
 */
export function roomFiles(pub: PublicContent, area: string | null = latestState()?.area ?? null, alone = false): string[] {
  const near = area === null ? undefined : [area, ...(alone ? [] : pub.areas.find((a) => a.id === area)?.connects ?? [])];
  const files = pub.areas.filter((a) => !near || near.includes(a.id)).flatMap((a) => {
    const l = layoutFor(pub, a.id);
    return [l.background, ...l.hotspots.flatMap((h) => [...(h.under ? [h.under] : []), ...(h.pictures ?? [])]).map((p) => p.file).filter(Boolean)]; // '' draws nothing
  });
  return [...new Set(files)];
}

/** The first overheard scene the room can start now that is not in the notebook yet. A heard one replays from the notebook. */
export function nextScene(pub: PublicContent, s: GameState): string | undefined {
  return actions(pub, s, { coreOnly: true }).flatMap((a) => (a.type === 'overhear' && !s.notebook.includes(a.scene) ? [a.scene] : []))[0];
}

/** The people other than Poirot who stand in the cat's room, in characters.json order. */
export function peopleHere(pub: PublicContent, s: GameState): string[] {
  return pub.characters.filter((c) => c.id !== 'poirot' && characterArea(pub, s, c.id) === s.area).map((c) => c.id);
}

/** People who only act in an overheard scene: part of the room until the cat has heard it, then a click replays it. */
export const SCENE_ONLY: Record<string, string> = { cook: 'S5' };

/** What a click on a person does: open the talk, replay their scene, or nothing (no target: the click reaches the room). */
export function personClick(s: GameState, id: string): { talk: true } | { scene: string } | undefined {
  const scene = SCENE_ONLY[id];
  if (!scene) return { talk: true };
  return s.notebook.includes(scene) ? { scene } : undefined;
}

/**
 * One card per topic the person can talk about now, in content order; lines that share a topic play together.
 * A topic gated on a found item carries that item's close-up as `image`.
 */
export function topicCards(pub: PublicContent, s: GameState, speaker: string): { topic: string; ids: string[]; heard: boolean; image?: string }[] {
  const topics = new Map<string, string[]>();
  for (const id of topicsFor(pub, s, speaker)) {
    const topic = pub.lines.find((l) => l.id === id)!.topic;
    topics.set(topic, [...(topics.get(topic) ?? []), id]);
  }
  return [...topics].map(([topic, ids]) => {
    const item = ids.map((id) => pub.lines.find((l) => l.id === id)!.needs).flatMap((n) => (n && 'found' in n && pub.evidence.some((e) => e.id === n.found) ? [n.found] : []))[0];
    return { topic, ids, heard: ids.every((id) => s.notebook.includes(id)), ...(item ? { image: `images/evidence/${item}.png` } : {}) };
  });
}

/** The cat sniffs the person: their current sniff text as the cat's line; none when they have no sniff text. */
export function sniffCues(pub: PublicContent, s: GameState, id: string): Cue[] {
  const text = current(pub.characters.find((c) => c.id === id)?.sniff, s)?.text;
  return text ? [{ kind: 'cat', text }] : []; // goes on by itself when read (2.4)
}

/** A notice cue's words in the player's language (decision 11: cues.json `notice:*`, one line each). */
export const noticeText = (pub: PublicContent, key: string): string => (pub.cues[key] ?? []).map((c) => t(c.text)).join(' ');

/**
 * The rooms with a room notice (`notice:room:<id>`, only Emily's bedroom) that the action unlocked: open now, shut
 * without what it added (JC1, John's keys).
 */
export function roomsOpened(pub: PublicContent, out: Pick<Outcome, 'state' | 'added'>): string[] {
  const before = { ...out.state, notebook: out.state.notebook.filter((id) => !out.added.includes(id)) };
  return pub.areas.filter((a) => pub.cues[`notice:room:${a.id}`] && a.needs && evaluate(a.needs, out.state) && !evaluate(a.needs, before)).map((a) => a.id);
}

/** The person's smells in the notebook, in finding order (decision 9): each a "Sniff, sniff: …" text. */
export const smellsBy = (pub: PublicContent, s: GameState, id: string): string[] =>
  s.notebook.flatMap((n) => { const e = smellEntry(pub, n); return e?.person === id ? [e.text] : []; });
