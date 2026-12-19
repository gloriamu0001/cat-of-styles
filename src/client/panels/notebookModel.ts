// The notebook's rules without Phaser, so tests check them (step 5.7). Owner: the Notebook lane.
import type { GameState, PublicContent } from '../../shared/content.ts';
import { smellEntry } from '../../shared/engine.ts';
import { t } from '../i18n.ts';
import { heardBy, met, notebookPeople } from './model.ts';

/** The found slots first, in finding order, then the empty ones (board NotebookEvidence: "in the order I found it"). */
export function foundFirst<T extends { id: string; image?: string }>(slots: T[], notebook: string[]): T[] {
  const found = slots.filter((s) => s.image).sort((a, b) => notebook.indexOf(a.id) - notebook.indexOf(b.id));
  return [...found, ...slots.filter((s) => !s.image)];
}

/** The Conversations card's rows: each person met, in content order, with the topics heard from them in finding order (once each). */
export function conversationRows(pub: PublicContent, s: GameState): { id: string; topics: string[]; lines: number }[] {
  return notebookPeople(pub).filter((id) => met(pub, s, id)).map((id) => {
    const lines = heardBy(pub, s, id);
    const smelled = s.notebook.some((n) => smellEntry(pub, n)?.person === id);
    return { id, topics: [...new Set(lines.map((l) => l.topic)), ...(smelled ? [SMELL] : [])], lines: lines.length };
  });
}

/** The topic a smell shows under in the notebook (decision 9). */
export const SMELL = 'Smell';

/**
 * What an action added to the notebook but has not played yet (board 17: a conversation enters the notebook only once it
 * happened in play). The reply holds its ids back, each one goes when its entry starts to play, and all go once the room
 * is idle with nothing queued, so nothing stays hidden.
 */
const unplayed = new Set<string>();
export const holdBack = (ids: string[]): void => { for (const id of ids) unplayed.add(id); };
export const played = (id: string): void => { unplayed.delete(id); };
export const allPlayed = (): void => unplayed.clear();
/** The notebook as the player has seen it play. */
export const asPlayed = (notebook: string[]): string[] => notebook.filter((id) => !unplayed.has(id));

/** A run of a bullet's words: **key words** are bold (in oxblood on the card). */
export interface Run { text: string; bold: boolean }

const OPEN = '‘“„「『', CLOSE = '’”」』', END = '.!?。！？', CJK = /[　-鿿＀-￯]/;
/** Whether the ' at `i` opens (1) or closes (-1) a quotation, or is an apostrophe (0): Emily's, Dutch 's avonds. */
const tick = (s: string, i: number): number => {
  const before = s[i - 1] ?? ' ', after = s[i + 1] ?? ' ';
  if (/\p{L}/u.test(before) && /\p{L}/u.test(after)) return 0;
  if (/\s/.test(before) && after === 's' && /\s/.test(s[i + 2] ?? ' ')) return 0;
  if (/[\s(]/.test(before) && !/\s/.test(after)) return 1;
  return /\S/.test(before) ? -1 : 0;
};

/**
 * An evidence card's text as bullets (board 08: "in bullet points"): a bullet a sentence, a quotation kept whole, a page
 * break (---) always a new bullet, a sentence of under four words (or eight characters in Chinese) joined to the one before.
 * Each bullet is its runs, **bold** marks honoured across sentences.
 */
export function cardBullets(text: string): Run[][] {
  const sentences: string[] = [];
  for (const para of text.split(/\s*\n\s*---\s*\n\s*/)) {
    let depth = 0, from = 0;
    const s = para.trim();
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (OPEN.includes(c)) depth++;
      else if (CLOSE.includes(c)) depth = Math.max(0, depth - 1);
      else if (c === "'") depth = Math.max(0, depth + tick(s, i));
      else if (c === '"') depth = depth ? depth - 1 : 1;
      if (!END.includes(c)) continue;
      // An end, once the quotations it closes are counted: "…death.' It reads" ends a sentence.
      let j = i + 1, d = depth;
      while (j < s.length && (CLOSE.includes(s[j]) || s[j] === '*' || (s[j] === "'" && tick(s, j) < 0) || END.includes(s[j]))) {
        if (s[j] === "'" || CLOSE.includes(s[j])) d = Math.max(0, d - 1);
        j++;
      }
      if (d) continue;
      if (j < s.length && !/\s/.test(s[j]) && !CJK.test(c)) continue; // "E.H." or "Mon. 16th"-like inner dots need a space after
      if (j < s.length && /\s/.test(s[j]) && /\d|[a-z]/.test(s[j + 1] ?? '') && !CJK.test(c)) continue; // "Mon. 16th", "a.m. the": not an end
      sentences.push(s.slice(from, j)); // its leading space kept, for a join
      from = j;
      depth = 0;
      i = j - 1;
    }
    if (s.slice(from).trim()) sentences.push(s.slice(from));
    sentences.push('---');
  }
  const short = (x: string) => (CJK.test(x) ? x.replace(/\*/g, '').length < 8 : x.replace(/\*/g, '').split(/\s+/).length < 4);
  const merged: string[] = [];
  let fresh = true;
  for (const x of sentences) {
    if (x === '---') { fresh = true; continue; }
    if (!fresh && short(x) && merged.length) merged[merged.length - 1] += x;
    else merged.push(x.trim());
    fresh = false;
  }
  let bold = false;
  return merged.map((b) => b.split('**').flatMap((part, k) => {
    if (k) bold = !bold;
    return part ? [{ text: part, bold }] : [];
  }));
}

/**
 * Whether a card's `text` already quotes its document in full (stage 5c rule 6: then no "Read the …" button): every line
 * of `doc` is in it, emphasis marks aside (the same parts as validate.ts checks).
 */
export const quotesInFull = (text: string, doc: string): boolean =>
  doc.split(/\n+(?:---\n+)?/).every((part) => text.replace(/\*\*/g, '').includes(part));

/** The button under a document's picture names what it is (board 08: "Read the label", not "Read the paper"). */
const read = (): Record<string, string> => ({
  E01: t('Read the note'), E13: t('Read the label'), E14: t('Read the label'), E17: t('Read the letter'), E23: t('Read the blotter'), E24: t('Read the will'),
  E28: t('Read the page'), E29: t('Read the label'), E30: t('Read the tag'), E31: t('Read the entries'), E33: t('Read the labels'), E37: t('Read the wrapping'),
  E38: t('Read the note'), E41: t('Read the papers'), E42: t('Read the letter'),
});
export const readLabel = (id: string): string => read()[id] ?? t('Read the paper');

