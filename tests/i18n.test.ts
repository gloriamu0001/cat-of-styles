import { existsSync, readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fontFor, labelWrap, setLanguage, t, wrapChinese } from '../src/client/i18n.ts';
import { paginate, PAGE_BREAK } from '../src/shared/text.ts';
import { loadContent } from '../src/shared/validate.ts';
import { allStrings, checkTranslation, dictFile } from '../tools/strings.ts';

const store = new Map<string, string>();
beforeEach(() => {
  (globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)) };
});

describe('i18n', () => {
  it('keeps "mon chat" and Latin names whole when Chinese wraps', () => {
    const w = (s: string) => s.length; // one unit a character
    expect(wrapChinese('封了火漆，mon chat。要打开', w, 8)).toBe('封了火漆，\nmon chat。\n要打开');
    expect(wrapChinese('他说Poirot来了', w, 4)).toBe('他说\nPoirot\n来了');
    expect(wrapChinese('一二三四五六', w, 4)).toBe('一二三四\n五六');
  });
  it('falls back to English', () => { setLanguage('nl'); expect(t('A text nobody translated')).toBe('A text nobody translated'); });
  it('remembers the language', async () => { setLanguage('zh'); vi.resetModules(); expect((await import('../src/client/i18n.ts')).getLanguage()).toBe('zh'); });
  it('Chinese uses a CJK font', () => { expect(fontFor('zh')).toMatch(/Songti SC/); });
  it('a label wraps between words, never inside one; Chinese, without spaces, between characters (playtest fix 8)', () => {
    for (const l of ['en', 'nl'] as const) { setLanguage(l); expect(labelWrap(164)).toEqual({ width: 164, useAdvancedWrap: false }); }
    setLanguage('zh');
    expect(labelWrap(164)).toEqual({ width: 164, useAdvancedWrap: true });
  });
  it('the Dutch menu labels are one word each, short enough for their 170 px slot', () => {
    const nl = read('content/i18n/nl.json');
    const labels = ['Notebook', 'Map', 'Characters', 'Hint', 'Solve', 'Settings'].map((k) => nl[k]);
    expect(labels.filter((w) => /\s/.test(w) || w.length > 10)).toEqual([]); // up to 10 letters (about 185 px at 36 px) fits between its short neighbours
  });
});

const read = (f: string) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {}) as Record<string, string>;
const { pub: P, reveal: R } = allStrings();

describe('translations', () => {
  it('every string has nl and zh', () => {
    for (const lang of ['nl', 'zh'] as const) {
      const pubDict = read(dictFile(lang, false)), secDict = read(dictFile(lang, true));
      expect(P.filter((s) => !(s in pubDict)), lang).toEqual([]);
      expect(R.filter((s) => !(s in secDict)), `${lang} reveal`).toEqual([]);
    }
  });
  it('placeholders are kept', () => {
    const bad = (['nl', 'zh'] as const).flatMap((l) => [false, true].flatMap((rv) =>
      Object.entries(read(dictFile(l, rv))).flatMap(([en, tr]) => (checkTranslation(en, tr) ? [`${l}: ${en}`] : []))));
    expect(bad).toEqual([]);
  });
  it('no reveal text in the public translation files', () => {
    for (const lang of ['nl', 'zh'] as const) expect(Object.keys(read(dictFile(lang, false))).filter((k) => !P.includes(k)), lang).toEqual([]);
  });
  it('a translated document pages at its own --- breaks', () => {
    const docs = loadContent().pub.evidence.filter((e) => e.tier === 'core' && e.document && e.docText);
    expect(docs.length).toBeGreaterThan(0);
    for (const lang of ['nl', 'zh'] as const) {
      const d = read(dictFile(lang, false));
      for (const e of docs) {
        const tr = d[e.docText!], pages = paginate(tr);
        expect(pages.length, `${lang} ${e.id}`).toBeGreaterThanOrEqual(tr.split(PAGE_BREAK).length);
        expect(pages.filter((p) => !p.trim() || p.includes('---')), `${lang} ${e.id}`).toEqual([]);
      }
    }
  });
  it('the translations are translations', () => {
    const nl = Object.entries(read(dictFile('nl', false))), zh = Object.values(read(dictFile('zh', false)));
    expect(nl.filter(([en, tr]) => en !== tr).length / nl.length).toBeGreaterThanOrEqual(0.8);
    expect(zh.filter((tr) => /\p{Script=Han}/u.test(tr)).length / zh.length).toBeGreaterThanOrEqual(0.9);
  });
});
