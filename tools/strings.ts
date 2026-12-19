import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { PublicContent } from '../src/shared/content.ts';
import { ROOMS } from '../src/client/rooms.ts';
import { lineCues, sceneCues } from '../src/shared/cues.ts';
import { revealScript } from '../src/shared/reveal.ts';
import { entryName } from '../src/shared/text.ts';
import { SUSPECTS, TREE, treeName } from '../src/shared/tree.ts';
import { loadContent } from '../src/shared/validate.ts';

// Every English string a player reads, and the checks and merge for its translations (spec 11). Keys are the English texts.

/** The string literals passed directly to t(...) in a source file; t(name) and template strings with ${ are skipped. */
export function literalKeys(source: string): string[] {
  return [...source.matchAll(/\bt\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1\s*\)/g)]
    .filter((m) => !(m[1] === '`' && m[2].includes('${')))
    .map((m) => m[2].replace(/\\(.)/g, '$1'));
}

const tidy = (xs: (string | undefined)[]): string[] => [...new Set(xs.filter((x): x is string => !!x))].sort();

export function publicStrings(pub: PublicContent, sources: string[]): string[] {
  const coreEv = pub.evidence.filter((e) => e.tier === 'core');
  const coreLines = pub.lines.filter((l) => l.tier === 'core');
  const coreScenes = pub.scenes.filter((s) => s.tier === 'core');
  const { catName: _c, startArea: _s, ...intro } = pub.intro;
  return tidy([
    ...pub.characters.flatMap((c) => [c.name, ...(c.sniff ?? []).map((x) => x.text)]),
    ...pub.characters.flatMap((c) => (c.profile ? [c.profile.relation, ...[...(c.profile.where ?? []), ...(c.profile.gain ?? []), ...(c.profile.known ?? []), ...(c.profile.questions ?? [])].map((f) => f.text)] : [])),
    ...pub.areas.flatMap((a) => [a.name, a.tag, a.shutTag, a.text, a.subtitle]),
    ...coreEv.flatMap((e) => [e.name, ...(e.facts ?? []), ...(e.smells ?? []), e.docText, ...e.states.flatMap((s) => [s.text, ...(s.subtitles ?? []), ...(s.smells ?? [])])]),
    ...coreLines.flatMap((l) => [l.text, l.topic, ...lineCues(pub, l.id).map((c) => c.text)]),
    ...pub.lines.map((l) => l.question), // Poirot asks it before a shown line, extra or core
    ...pub.lines.filter((l) => l.id.startsWith('PO9-')).map((l) => l.text), // Poirot names the weak part when Solve is not open yet (D3)
    ...coreScenes.flatMap((s) => [...s.beats.map((b) => b.text), ...sceneCues(pub, s.id).map((c) => c.text)]),
    // The Timeline: every row, and the statements of core lines and scenes (an extra line is never heard).
    ...pub.timeline.flatMap((ev) => [ev.when, ev.what, ...(ev.says ?? []).filter((x) => [...coreLines, ...coreScenes].some((y) => y.id === x.id)).map((x) => x.text)]),
    ...pub.hints.flatMap((h) => [h.soft, h.firm, h.reason]),
    ...pub.acts.flatMap((a) => [a.title, a.stake, a.opens]),
    ...Object.values(pub.events).flatMap((ev) => [ev.title, ...ev.steps.map((s) => s.text),
      ev.call?.text, ev.call?.prompt, ev.call?.button]),
    ...Object.values(pub.cues).flat().flatMap((c) => [c.text, c.label?.text]),
    ...Object.values(intro).flat(),
    ...[...coreEv, ...coreLines, ...coreScenes].map((x) => entryName(pub, x.id)),
    ...SUSPECTS.flatMap((b) => [b.short, treeName(pub, b)]), TREE.title, ...TREE.headings.map((h) => h.text),
    ...Object.values(ROOMS).flatMap((l) => l.hotspots).filter((h) => coreEv.some((e) => e.id === h.item)).map((h) => h.label), // the prompt heading
    ...sources.flatMap(literalKeys),
  ]);
}

export function revealStrings(pub: PublicContent, endings: unknown): string[] {
  const script = revealScript(pub, endings);
  const { verdict, right } = endings as { verdict?: Record<string, Record<string, string>>; right?: Record<string, { text: string }> };
  return tidy([...[...script.blocks.flatMap((b) => b.cues), ...script.fallback].map((c) => c.text),
    ...Object.values(verdict ?? {}).flatMap(Object.values), ...Object.values(right ?? {}).map((c) => c.text)]); // step 4.1's Verdict
}

/** Step 4.1: the Make your case window's texts (content/public/case.json). */
export function caseStrings(c: { intro: string; greeting: string; questions: { text: string; options?: { text: string }[] }[] }): string[] {
  return [c.intro, c.greeting, ...c.questions.flatMap((q) => [q.text, ...(q.options ?? []).map((o) => o.text)])];
}

const tsFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
  d.isDirectory() ? tsFiles(join(dir, d.name)) : d.name.endsWith('.ts') ? [join(dir, d.name)] : []);

export function allStrings(root = '.'): { pub: string[]; reveal: string[] } {
  const { pub, sec } = loadContent(join(root, 'content'));
  const P = tidy([...publicStrings(pub, tsFiles(join(root, 'src/client')).map((f) => readFileSync(f, 'utf8'))),
    ...caseStrings(JSON.parse(readFileSync(join(root, 'content/public/case.json'), 'utf8')))]);
  // A reveal text that is part of a public text (a quote of a document) is public anyway, and the bundle holds it.
  const rv = revealStrings(pub, sec.endings), quoted = new Set(rv.filter((s) => P.some((p) => p.includes(s))));
  return { pub: tidy([...P, ...quoted]), reveal: rv.filter((s) => !quoted.has(s)) };
}

export const MARKS = ['{cat}', '---', '\n', '*', '<cat>', '</cat>'];

/** 'empty', the first mark whose count differs ('{cat}: 1 → 0'), or changed {word} placeholders; undefined when all are kept. */
export function checkTranslation(en: string, tr: string): string | undefined {
  if (!tr.trim()) return 'empty';
  const count = (s: string, m: string) => s.split(m).length - 1;
  const bad = MARKS.find((m) => count(en, m) !== count(tr, m));
  if (bad !== undefined) return `${JSON.stringify(bad).slice(1, -1)}: ${count(en, bad)} → ${count(tr, bad)}`;
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(' ');
  return holes(en) === holes(tr) ? undefined : `placeholders: ${holes(en)} → ${holes(tr)}`;
}

export function mergeInto(dict: Record<string, string>, chunk: Record<string, string>, known: string[]):
  { dict: Record<string, string>; rejected: { en: string; why: string }[]; stale: number } {
  const ok = new Set(known), out = { ...dict }, rejected: { en: string; why: string }[] = [];
  for (const [en, tr] of Object.entries(chunk)) {
    const why = ok.has(en) ? checkTranslation(en, tr) : 'unknown';
    if (why) rejected.push({ en, why });
    else out[en] = tr;
  }
  const stale = Object.keys(out).filter((k) => !ok.has(k));
  return { dict: Object.fromEntries(Object.entries(out).filter(([k]) => ok.has(k)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))), rejected, stale: stale.length };
}

export const dictFile = (lang: 'nl' | 'zh', reveal: boolean): string => `content/${reveal ? 'secret/' : ''}i18n/${lang}.json`;

const readDict = (f: string): Record<string, string> => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {});

if (import.meta.main) {
  const [cmd, lang, chunkFile] = process.argv.slice(2).filter((a) => a !== '--reveal');
  const reveal = process.argv.includes('--reveal');
  if ((cmd !== '--missing' && cmd !== '--merge') || (lang !== 'nl' && lang !== 'zh') || (cmd === '--merge' && !chunkFile)) {
    console.error('usage: node tools/strings.ts --missing <nl|zh> [--reveal] | --merge <nl|zh> <chunk.json> [--reveal]');
    process.exit(1);
  }
  const all = allStrings(), known = reveal ? all.reveal : all.pub, file = dictFile(lang, reveal), dict = readDict(file);
  if (cmd === '--missing') console.log(JSON.stringify(known.filter((s) => !(s in dict)), null, 2));
  else {
    const chunk = JSON.parse(readFileSync(chunkFile, 'utf8'));
    const r = mergeInto(dict, chunk, known);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(r.dict, null, 2)}\n`);
    console.log(`merged ${Object.keys(chunk).length - r.rejected.length}, rejected ${r.rejected.length}, stale removed ${r.stale}`);
    for (const x of r.rejected) console.log(`${JSON.stringify(x.en)}: ${x.why}`);
  }
}
