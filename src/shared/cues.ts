// Pure helpers for cue lists: caption pieces, hold times, the Enter key rule, and the cue lists built from content.
import type { Area, Cue, GameState, PublicContent } from './content.ts';
import { callAnswered, evaluate, seenState } from './engine.ts';

export const CAPTION_WORDS = 12;
export const SKIP_MS = 1000;

const words = (t: string) => t.split(/\s+/).filter(Boolean);

/** The text cut at its <cat>cat lines</cat> (what the cat sees happen during someone's line), in order, single-spaced, without the marks or **bold** marks. */
export function segments(text: string): { cat: boolean; text: string }[] {
  return text.replace(/\*\*(.+?)\*\*/g, '$1').split(/<cat>(.+?)<\/cat>/)
    .map((part, i) => ({ cat: i % 2 === 1, text: part.replace(/\s+/g, ' ').trim() }))
    .filter((s) => s.text);
}

/** What the speaker's voice says: everything except the cat lines (the narrator voices those). */
export const spoken = (text: string): string => segments(text).filter((s) => !s.cat).map((s) => s.text).join(' ');

/**
 * The narrator's voice file for a text: `voices/cat/<hex>.mp3`, the 32-bit FNV-1a hash of its UTF-8 spoken words. Every
 * `kind: 'cat'` cue is the narrator, so its voice is `narratorFile(cue.text)` and no cue needs an id.
 */
export function narratorFile(text: string): string {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(spoken(text))) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return `voices/cat/${h.toString(16).padStart(8, '0')}.mp3`;
}

const SMALL = new Set('a an the and or but nor so of to in on at by for from with into across over under as his her its their my your our this that these those mr mrs miss dr'.split(' '));

/**
 * A sentence over maxWords in as few pieces as fit: each cut goes after a comma, semicolon, colon or dash if one is in
 * reach, else not after a small word such as "the", and nearest an even split (ties: the longer first piece). No piece
 * is under 3 words, so no stray tail like "mon chat."
 */
function cutSentence(w: string[], maxWords: number): string[] {
  if (w.length <= maxWords) return [w.join(' ')];
  const k = Math.ceil(w.length / maxWords), even = w.length / k;
  let cut = Math.ceil(even), best = Infinity;
  for (let i = Math.max(3, w.length - (k - 1) * maxWords); i <= Math.min(maxWords, w.length - 3); i++) { // the rest still fits in k - 1 pieces
    const cost = Math.abs(i - even) + (/[,;:—–]["'”’]?$/.test(w[i - 1]) ? 0 : 100) + (SMALL.has(w[i - 1].toLowerCase()) ? 50 : 0);
    if (cost <= best) [cut, best] = [i, cost];
  }
  return [w.slice(0, cut).join(' '), ...cutSentence(w.slice(cut), maxWords)];
}

/** Pieces of a plain text: cut at sentence ends first, then inside a long sentence (`cutSentence`). A stage direction passes maxWords 16 so it stays whole. */
export function captionPieces(text: string, maxWords = CAPTION_WORDS): string[] {
  const pieces: string[] = [];
  let run: string[] = [];
  const flush = () => { if (run.length) pieces.push(run.join(' ')); run = []; };
  for (const sentence of words(text).join(' ').split(/(?<=[.!?…]["'”’)]*)\s+/).filter(Boolean)) {
    const w = words(sentence);
    if (w.length > maxWords) {
      flush();
      pieces.push(...cutSentence(w, maxWords));
    } else {
      if (run.length && words(run.join(' ')).length + w.length > maxWords) flush();
      run.push(sentence);
    }
  }
  flush();
  return pieces;
}

/** Shares `seconds` by word count; the last piece takes the remainder, so the sum equals `seconds`. */
export function pieceTimes(pieces: string[], seconds: number): number[] {
  const counts = pieces.map((p) => words(p).length), total = counts.reduce((a, b) => a + b, 0);
  const times = counts.map((c) => (seconds * c) / total);
  if (times.length) times[times.length - 1] = seconds - times.slice(0, -1).reduce((a, b) => a + b, 0);
  return times;
}

export function holdSeconds(cue: Cue, voiceSeconds?: number): number {
  const n = words(cue.text).length;
  const base = voiceSeconds ?? (cue.kind === 'speech' ? n / 2.5 : Math.max(2, n / 3));
  return Math.max(base, cue.seconds ?? 0);
}

/** The Enter rule: released before 1 second is 'next'; held for 1 second is 'skip'; still down before that is undefined. */
export function enterAction(heldMs: number, released: boolean): 'next' | 'skip' | undefined {
  if (heldMs >= SKIP_MS) return 'skip';
  return released ? 'next' : undefined;
}

export const portrait = (id: string): string => `images/portrait/${id}.png`;

/** The name of the person whose portrait `image` is, so a missing portrait shows a name card; '' for any other picture. */
export const portraitName = (pub: PublicContent, image?: string): string =>
  pub.characters.find((c) => portrait(c.id) === image)?.name ?? '';

/** One cue per segment: a cat line is a cat cue (the narrator's voice); a spoken part is a speech cue, `<id>-<n>` when there are several. */
function spokenCues(text: string, speaker: string, id: string): Cue[] {
  const segs = segments(text);
  const many = segs.filter((x) => !x.cat).length > 1;
  const image = portrait(speaker);
  let n = 0;
  return segs.map((x): Cue => (x.cat ? { kind: 'cat', text: x.text } : { kind: 'speech', id: many ? `${id}-${++n}` : id, speaker, text: x.text, image }));
}

export function lineCues(pub: PublicContent, id: string): Cue[] {
  const l = pub.lines.find((x) => x.id === id);
  return l ? spokenCues(l.text, l.speaker, l.id) : [];
}

/** A beat with a speaker plays like a line, with the id `<sceneId>-<n>`; a beat without one is the cat's line. */
export function sceneCues(pub: PublicContent, id: string): Cue[] {
  return pub.scenes.find((x) => x.id === id)?.beats.flatMap((b, i) => (b.speaker
    ? spokenCues(b.text, b.speaker, `${id}-${i + 1}`)
    : segments(b.text).map((x): Cue => ({ kind: 'cat', text: x.text })))) ?? [];
}

/** The last cue of a list stays until Enter or a click. */
const waitLast = (cues: Cue[]): Cue[] => cues.map((c, i) => (i === cues.length - 1 ? { ...c, wait: true } : c));

/** The subtitles of the state the cat saw; none on a replay, so the notebook shows the full card. */
export function findCues(pub: PublicContent, s: GameState, id: string, replay = false): Cue[] {
  const st = seenState(pub.evidence.find((e) => e.id === id), s);
  if (replay || !st?.subtitles) return [];
  const image = st.image ?? `images/evidence/${id}.png`;
  return waitLast(st.subtitles.map((text) => ({ kind: 'cat', text, image, motion: 'push' })));
}

export function arrivalCues(pub: PublicContent, areaId: string): Cue[] {
  const subtitle = pub.areas.find((a) => a.id === areaId)?.subtitle;
  return subtitle ? [{ kind: 'cat', text: subtitle, image: `images/room/${areaId}.png` }] : [];
}

/** What shows when the cat arrives: the event whose call it answered, else on a first visit the room's subtitle or card. */
export function arrival(pub: PublicContent, before: GameState, after: GameState): { event: string } | { cues: Cue[] } | { card: Area } | undefined {
  const ev = callAnswered(pub, before, after);
  if (ev) return { event: Object.keys(pub.events).find((k) => pub.events[k] === ev)! };
  if (evaluate({ visited: after.area }, before)) return undefined;
  const cues = arrivalCues(pub, after.area);
  if (cues.length) return { cues };
  const card = pub.areas.find((a) => a.id === after.area);
  return card && { card };
}

/** The event's hand-written cue list, else one sound caption per step. */
export function eventCues(pub: PublicContent, id: string): Cue[] {
  if (pub.cues[id]) return pub.cues[id];
  const ev = pub.events[id];
  return waitLast((ev?.steps ?? []).map((st) => ({ kind: 'sound', text: st.text, sound: st.sound, image: ev.image })));
}

/** Every speech cue of every line, scene and hand-written cue list; an id can repeat (a line also used as a cue). */
export const speechCues = (pub: PublicContent): Cue[] =>
  [...pub.lines.flatMap((l) => lineCues(pub, l.id)), ...pub.scenes.flatMap((sc) => sceneCues(pub, sc.id)), ...Object.values(pub.cues).flat()]
    .filter((c) => c.kind === 'speech');

/**
 * Poirot's question before a person's line (decision D6, 2026-12-18): the line's topic, word for word, voiced as
 * `q-<id>`. Only a topic that is a question (every core topic), or a line's own `question` (DB4's "cocoa", LC6's "Wales").
 */
export function questionCue(pub: PublicContent, id: string): Cue | undefined {
  const l = pub.lines.find((x) => x.id === id);
  const text = l?.question ?? (l?.topic.endsWith('?') ? l.topic : undefined);
  return l && l.speaker !== 'poirot' && text ? { kind: 'speech', speaker: 'poirot', id: `q-${l.id}`, text } : undefined;
}

/** Every speech cue that can play (Poirot's questions too), once per voice id (validate checks a shared id has one text), and each hint's soft, firm and reason line in Poirot's voice. */
export function voiced(pub: PublicContent): { id: string; speaker: string; text: string }[] {
  const questions = pub.lines.flatMap((l) => questionCue(pub, l.id) ?? []);
  const speech = [...speechCues(pub), ...questions].map((c) => ({ id: c.id!, speaker: c.speaker!, text: c.text }));
  const hints = pub.hints.flatMap((h) => [{ id: `${h.id}-soft`, speaker: 'poirot', text: h.soft }, { id: `${h.id}-firm`, speaker: 'poirot', text: h.firm },
    ...(h.reason ? [{ id: `${h.id}-reason`, speaker: 'poirot', text: h.reason }] : [])]);
  return [...new Map([...speech, ...hints].map((v) => [v.id, v] as const)).values()];
}
