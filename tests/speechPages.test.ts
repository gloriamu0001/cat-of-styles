// Step 5.3 (spec: Speech): pages of a spoken line never pass 3 bubble lines or 2 subtitle lines, in English, Dutch and
// Chinese, at desktop and phone sizes. The game counts lines with the real text object; here a font model wider than
// Georgia stands in for it, so a page that fits here fits in the game.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MAX_LINES, pages } from '../src/client/speechPages.ts';
import { MIN, minFor } from '../src/client/ui/styles.ts';
import { segments } from '../src/shared/cues.ts';

const CJK = /[㐀-鿿豈-｠　-〿]/;
/** A character's width in em, at or above Georgia's (and the system serif's for Chinese). */
function em(ch: string): number {
  if (CJK.test(ch) || /[—…]/.test(ch)) return 1;
  if (/[MW]/.test(ch)) return 1;
  if (/[mw]/.test(ch)) return 0.84;
  if (/\p{Lu}|\d/u.test(ch)) return 0.78;
  if (/\p{Ll}/u.test(ch)) return 0.58;
  if (ch === ' ') return 0.28;
  return /[.,;:!?'’‘"“”()\-]/.test(ch) ? 0.38 : 0.7;
}
const width = (s: string, font: number) => Array.from(s).reduce((n, ch) => n + em(ch) * font, 0);

/** Lines once wrapped as Phaser's advanced wrap does: by words, and a word too long for a line by characters. */
function lineCount(text: string, wrap: number, font: number): number {
  let lines = 1, line = 0;
  for (const word of text.split(' ')) {
    const w = width(word, font), sp = line ? width(' ', font) : 0;
    if (line + sp + w <= wrap) { line += sp + w; continue; }
    if (w <= wrap) { lines++; line = w; continue; }
    if (line) lines++;
    line = 0;
    for (const ch of Array.from(word)) {
      if (line + width(ch, font) > wrap) { lines++; line = 0; }
      line += width(ch, font);
    }
  }
  return lines;
}

/** The bubble's and the subtitle's wrap width and font size at growth k (Bubble.ts and Subtitle.ts). */
function boxes(k: number) {
  const px = (b: number) => Math.ceil((b * 4 * k) / 3 - 1e-9);
  return {
    bubble: { wrap: px(360) - 2 * px(18), font: px(18) },
    subtitle: { wrap: Math.min(px(880), 1920 - 2 * px(120)) - 2 * px(28), font: px(21) },
  };
}
const SIZES = { desktop: boxes(1), phone: boxes(minFor(844, 390).text / MIN.text) };

const nl = JSON.parse(readFileSync('content/i18n/nl.json', 'utf8')) as Record<string, string>;
const zh = JSON.parse(readFileSync('content/i18n/zh.json', 'utf8')) as Record<string, string>;
// Every string with a translation, which covers every spoken line; cat lines are cut off first, as lineCues does.
const said = (texts: string[]) => texts.flatMap((t) => segments(t).filter((s) => !s.cat).map((s) => s.text));
const LANGS = { en: said(Object.keys(nl)), nl: said(Object.values(nl)), zh: said(Object.values(zh)) };

describe('pages', () => {
  const words = (s: string) => s.split(' ').length;
  const byWords = (n: number) => (s: string) => Math.ceil(words(s) / n); // n words a line
  it('an authored --- break starts a new page and never shows', () => {
    expect(pages('One. Two.\n\n---\n\nThree.', 3, byWords(9))).toEqual(['One. Two.', 'Three.']);
  });
  it('a line that fits stays whole', () => expect(pages('One. Two.', 3, byWords(4))).toEqual(['One. Two.']));
  it('cuts at sentence ends, whole sentences sharing a page while they fit', () => {
    expect(pages('A b c. D e f. G h i j k.', 1, byWords(6))).toEqual(['A b c. D e f.', 'G h i j k.']);
  });
  it('a title\'s full stop does not end a sentence', () => {
    expect(pages('Ask Mr. Inglethorp now. Then go.', 1, byWords(4))).toEqual(['Ask Mr. Inglethorp now.', 'Then go.']);
  });
  it('a sentence too long is cut at its commas, then between words', () => {
    expect(pages('a b c, d e f g h i.', 1, byWords(3))).toEqual(['a b c,', 'd e f', 'g h i.']);
  });
  it('the start of a cut sentence shares the page before it when it fits', () => {
    expect(pages('A b. C d, e f g.', 1, byWords(4))).toEqual(['A b. C d,', 'e f g.']);
  });
  it('Chinese is cut after its full stops, then between characters', () => {
    const chars = (n: number) => (s: string) => Math.ceil(Array.from(s).length / n);
    expect(pages('我是猫。这是我的家。', 1, chars(6))).toEqual(['我是猫。', '这是我的家。']);
    expect(pages('一二三四五六七八', 1, chars(3))).toEqual(['一二三', '四五六', '七八']);
  });
});

describe('every spoken line pages within the limits', () => {
  for (const [size, box] of Object.entries(SIZES)) {
    for (const [lang, texts] of Object.entries(LANGS)) {
      for (const place of ['bubble', 'subtitle'] as const) {
        it(`${lang}, ${place}, ${size}`, () => {
          const { wrap, font } = box[place];
          const count = (s: string) => lineCount(s, wrap, font);
          const over: string[] = [];
          for (const text of texts) {
            const out = pages(text, MAX_LINES[place], count);
            expect(out.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, '')); // nothing lost or added
            for (const p of out) if (count(p) > MAX_LINES[place]) over.push(p);
          }
          expect(over).toEqual([]);
        });
      }
    }
  }
});
