// Plays a cue list through a Stage. Pure, so tests need no browser: the stage draws, plays and keeps time.
import type { Cue, Evidence, GameState, PublicContent } from '../shared/content.ts';
import { CAPTION_WORDS, captionPieces, findCues, holdSeconds, narratorFile, pieceTimes, portrait } from '../shared/cues.ts';
import { seenState } from '../shared/engine.ts';
import type { Playing } from './audio.ts';

const ACTION_WORDS = 16; // a stage direction stays one caption piece up to this length
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
const CJK_CHARS = 32; // about two lines of a bubble at UI.text, as 12 English words are

const splitAfter = (text: string, marks: string) => text.split(new RegExp(`(?<=[${marks}][”’」』）)]*)(?![”’」』）)])`)).filter(Boolean);

/**
 * Chinese has no spaces to count words by. As captionPieces does with words: whole sentences are packed into pieces of
 * at most CJK_CHARS characters; a longer sentence is cut after its commas, and a clause still too long every CJK_CHARS.
 */
function cjkPieces(text: string): string[] {
  const out: string[] = [];
  let run = '';
  const add = (part: string) => {
    if (run && Array.from(run).length + Array.from(part).length > CJK_CHARS) {
      out.push(run);
      run = '';
    }
    run += part;
  };
  for (const sentence of splitAfter(text.replace(/\s+/g, ' ').trim(), '。！？…')) {
    if (Array.from(sentence).length <= CJK_CHARS) { add(sentence); continue; }
    for (const clause of splitAfter(sentence, '；，、：')) {
      let c = Array.from(clause);
      for (; c.length > CJK_CHARS; c = c.slice(CJK_CHARS)) add(c.slice(0, CJK_CHARS).join(''));
      add(c.join(''));
    }
  }
  if (run) out.push(run);
  return out;
}

export interface Stage {
  show(cue: Cue, piece: string, page?: number, pages?: number, waits?: boolean): void; // the cue's picture or clip (once per cue) and this piece (page from 0); `waits`: it stays until the player goes on (the continue mark)
  pages?(cue: Cue, caption: string): string[] | undefined; // the caption's pages as drawn (speechPages.ts); undefined: cut by word count
  voice(cue: Cue): Promise<Playing | undefined>;   // `voicePath(cue)`; the runner calls it for speech and cat cues. show() plays cue.sound.
  sleep(seconds: number): Promise<void>;           // resolves early on "next"; does not resolve while paused
  waitGo(): Promise<void>;                         // the player goes on (a click, Space, an arrow key)
  closed(): boolean;                               // skipped, or the scene shut down
}

let lastCat: Cue[] = [];
/** The last `cat` cue that `runCues` showed. */
export const lastCatCue = (): Cue | undefined => lastCat[lastCat.length - 1];
/** The cat cues of the last list that had any, in order: a click on the cat says them again from the start (rule 12). */
export const lastCatSpeech = (): Cue[] => [...lastCat];

/** The voice file of a cue: a speech cue's `voiceFile(id)` (a cat cue with an id too: the intro's), the narrator's `narratorFile(text)`, else none. */
export function voicePath(cue: Cue, voiceFile: (id: string) => string = (id) => `voices/${id}.mp3`): string | undefined {
  if (cue.kind === 'speech' || (cue.kind === 'cat' && cue.id)) return cue.id ? voiceFile(cue.id) : undefined;
  return cue.kind === 'cat' ? narratorFile(cue.text) : undefined;
}

/** A voiced line's last page turns this long after its voice ends (spec: Speech; review fix S10: 0.2 was too quick). */
export const TURN_AFTER_VOICE = 0.5;
/** Review fix S10: a line without a voice stays this much longer per word than the shared reading time (holdSeconds). */
export const READ_PACE = 1.25;

/** How long a cue's pieces stay in all: its voice, else its reading time at READ_PACE, at least its own `seconds`. */
export function readSeconds(cue: Cue, voiceSeconds?: number): number {
  return voiceSeconds !== undefined ? holdSeconds(cue, voiceSeconds) : Math.max(holdSeconds(cue) * READ_PACE, cue.seconds ?? 0);
}

/**
 * Each cue's pieces (pages, cut at sentence ends) share its hold time: the voice length, or without a voice a reading time
 * (holdSeconds). A voiced cue's last page turns TURN_AFTER_VOICE seconds after the voice ends. A `wait` cue's last piece
 * stays until the player goes on, and so does every piece with `waitForMe` (Settings, "Speech advance: Manual").
 * `tr` translates the whole caption before it is cut; voices and hold times stay with the English cue.
 */
export async function runCues(cues: Cue[], stage: Stage, tr: (text: string) => string = (x) => x, opts: { waitForMe?: boolean } = {}): Promise<'done' | 'closed'> {
  let catSeen = false;
  for (const cue of cues) {
    if (stage.closed()) return 'closed';
    const playing = cue.kind === 'speech' || cue.kind === 'cat' ? await stage.voice(cue) : undefined;
    const caption = tr(cue.text);
    // shortcut: Chinese pieces share the hold time equally (pieceTimes counts words); weigh by characters if a zh line drags.
    const pieces = stage.pages?.(cue, caption) ?? (CJK.test(caption) ? cjkPieces(caption) : captionPieces(caption, cue.kind === 'action' ? ACTION_WORDS : CAPTION_WORDS));
    const times = pieceTimes(pieces, readSeconds(cue, playing?.seconds));
    for (const [i, piece] of pieces.entries()) {
      if (stage.closed()) break;
      if (i === 0 && cue.kind === 'cat') {
        if (!catSeen) lastCat = [];
        catSeen = true;
        lastCat.push(cue);
      }
      const waits = !!opts.waitForMe || (!!cue.wait && i === pieces.length - 1);
      stage.show(cue, piece, i, pieces.length, waits);
      await (waits ? stage.waitGo() : stage.sleep(times[i]));
    }
    if (stage.closed()) {
      playing?.stop();
      return 'closed';
    }
    await playing?.ended;
    if (playing && !opts.waitForMe && !cue.wait && !stage.closed()) await stage.sleep(TURN_AFTER_VOICE);
  }
  return stage.closed() ? 'closed' : 'done';
}

type Point = { x: number; y: number };
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/**
 * Whether the cue's own picture or clip goes up in the gold frame. Not the speaker's own portrait (the corner shows it),
 * not a stage direction's portrait (lineCues gives it the speaker's), and in the Room scene not the room it already shows.
 */
export function framed(cue: Cue, inRoom: boolean): boolean {
  if (cue.clip) return true;
  const img = cue.image;
  if (!img || img === portrait(cue.speaker ?? '')) return false;
  if (cue.kind === 'action' && img.startsWith('images/portrait/')) return false;
  return !(inRoom && img.startsWith('images/room/'));
}

/**
 * A cutscene (a list with a framed picture or clip) waits on its last line, so the tap that leaves it is the player's and
 * never lands on the room that shows again. A list with Replay and Go on waits there already.
 */
export function cutsceneWaits(cues: Cue[], inRoom: boolean, replay = false): Cue[] {
  if (replay || !cues.some((c) => framed(c, inRoom))) return cues;
  return cues.map((c, i) => (i === cues.length - 1 ? { ...c, wait: true } : c));
}

/**
 * Where a cue is drawn (spec: Speech): a speaker you can see talks in a bubble, one you can't in a subtitle; titles,
 * sounds, stage directions and tips go in the band. `covered`: a framed picture or a card hides the room; `anchor`: the
 * cat's or the speaker's head on screen.
 */
export function placeOf(cue: Cue, covered: boolean, anchor: Point | undefined): 'bubble' | 'subtitle' | 'band' {
  if (cue.kind !== 'cat' && cue.kind !== 'speech') return 'band';
  return anchor && !covered ? 'bubble' : 'subtitle';
}

/**
 * A w × h bubble above and beside `head` (the top of the speaker's head): its near bottom corner just above the head, on
 * the side with more room, kept inside the page and below the menu (`menu`: the left and bottom of its box) when it
 * would cover it.
 */
export function bubbleAt(head: Point, w: number, h: number, menu: { left: number; bottom: number }): Point {
  const M = 24, GAP = 16;
  const x = clamp(head.x <= 960 ? head.x + GAP : head.x - GAP - w, M, 1920 - M - w);
  let y = clamp(head.y - GAP - h, M, 1080 - M - h);
  if (x + w > menu.left && y < menu.bottom + GAP) y = menu.bottom + GAP;
  return { x, y };
}

/**
 * What the evidence card holds: the close-up, the name, the smells, the fact chips, the notebook text, the document behind
 * the "Read the paper" button, and the cat's first line on a find (step 2.4; since D7, 2026-12-18, a subtitle over the card while
 * its voice plays). The line carries no picture (the card shows it) and no wait.
 */
export function cardContent(pub: PublicContent, s: GameState, id: string, replay = false): {
  image: string; title: string; smells: string[]; facts: string[]; text: string; paper?: { hand: NonNullable<Evidence['document']>; text: string }; cues: Cue[];
} {
  const e = pub.evidence.find((x) => x.id === id);
  const st = seenState(e, s);
  return {
    image: st?.image ?? `images/evidence/${id}.png`,
    title: e?.name ?? id,
    smells: st?.smells ?? e?.smells ?? [],
    facts: e?.facts ?? [],
    text: st?.text ?? '',
    paper: e?.document && e.docText ? { hand: e.document, text: e.docText } : undefined,
    cues: findCues(pub, s, id, replay).slice(0, 1).map(({ image: _i, motion: _m, wait: _w, ...c }) => c),
  };
}

// shortcut: *italic* and **bold** marks are dropped, because a Phaser text has one style; draw them when a card needs it.
/** The card's text as one column: its `---` page breaks become paragraph breaks, its emphasis marks go. */
export const cardColumn = (text: string): string => text.replace(/\*/g, '').replace(/\s*\n\s*---\s*\n\s*/g, '\n\n').trim();
