// Every string a player can read goes through t() when it is drawn. Keys are the English source texts.
import type * as Phaser from 'phaser';
import nl from '../../content/i18n/nl.json';
import zh from '../../content/i18n/zh.json';
import { SERIF } from './ui/styles.ts';

export type Lang = 'en' | 'nl' | 'zh';
export const LANGS: { id: Lang; name: string }[] = [{ id: 'en', name: 'English' }, { id: 'nl', name: 'Nederlands' }, { id: 'zh', name: '简体中文' }];

const KEY = 'cat-of-styles:lang';
const TABLES: Record<Lang, Record<string, string>> = { en: {}, nl: { ...nl }, zh: { ...zh } };

function saved(): Lang {
  try {
    const l = localStorage.getItem(KEY);
    return LANGS.some((x) => x.id === l) ? (l as Lang) : 'en';
  } catch { return 'en'; } // no storage (Safari private mode, Node): English
}
let lang: Lang = saved();

/** The text in the current language; the English text itself when there is no translation (never an empty box or a key). */
export const t = (text: string): string => TABLES[lang][text] || text;

export function setLanguage(l: Lang): void {
  lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* a refusing storage only forgets the choice */ }
}

export const getLanguage = (): Lang => lang;

/** A label's wrap: between words, never inside one; Chinese, which has no spaces, between characters. */
export const labelWrap = (width: number) => ({ width, useAdvancedWrap: lang === 'zh' });

/**
 * Chinese wraps between characters, never inside a Latin word or "mon chat": Phaser's advanced wrap breaks at the space
 * in "mon chat" and can cut a Latin name between letters. Closing punctuation stays with what it follows. `width` measures a string as drawn.
 */
export function wrapChinese(text: string, width: (s: string) => number, max: number): string {
  return text.split(/\r\n|\r|\n/).map((line) => {
    const out: string[] = [];
    let cur = '';
    for (const u of line.match(/(?:[Mm]on chat|[A-Za-z0-9'’-]+|[^ ])[，。、！？；：”’）》」』…]*| +/gu) ?? []) {
      if (cur && u.trim() && width(cur + u) > max) { out.push(cur.trimEnd()); cur = ''; }
      if (cur || u.trim()) cur += u; // no space at the start of a line
    }
    return [...out, cur.trimEnd()].join('\n');
  }).join('\n');
}

/**
 * `label` in one row if it is at most `max` wide, else in two rows broken where the wider row is narrowest (door tags, stage 5d):
 * at a space, after a hyphen, or in Chinese between two characters (never inside a Latin name), each row at least three
 * characters long. `width` measures a row.
 */
export function tagRows(label: string, width: (s: string) => number, max: number): string {
  if (label.includes('\n') || width(label) <= max) return label;
  const latin = /[A-Za-z0-9'’-]/, close = /[，。、！？；：”’）》」』…]/;
  let best = label, bw = Infinity;
  for (let i = 1; i < label.length; i++) {
    const a = label[i - 1], b = label[i];
    const at = b === ' ' ? i + 1 : a === '-' || (a !== ' ' && !latin.test(a) && !latin.test(b) && !close.test(b)) ? i : -1;
    if (at < 0) continue;
    const rows = [label.slice(0, i).trim(), label.slice(at).trim()];
    const w = Math.max(...rows.map(width));
    if (rows.every((r) => r.length >= 3) && w < bw) { bw = w; best = rows.join('\n'); } // no row of one or two characters (大/厅)
  }
  return best;
}

/** Makes Phaser's advanced wrap use wrapChinese while the language is Chinese (main.ts calls it once). */
export function chineseWrap(Text: typeof Phaser.GameObjects.Text): void {
  const own = Text.prototype.advancedWordWrap;
  Text.prototype.advancedWordWrap = function (this: Phaser.GameObjects.Text, text: string, ctx: CanvasRenderingContext2D, max: number) {
    return lang === 'zh' ? wrapChinese(text, (s) => ctx.measureText(s).width + s.length * this.letterSpacing, max) : own.call(this, text, ctx, max);
  };
}

/** Merges a table of translations into a language (the reveal file brings its own). */
export function addStrings(l: Lang, map: Record<string, string>): void { Object.assign(TABLES[l], map); }

/** The reading font for every language; its stack falls back to the system serif for Chinese. Titles use TITLE_SERIF. */
export const fontFor = (_l: Lang): string => SERIF;
