import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import caseData from '../content/public/case.json';
import { apply, newGame } from '../src/shared/engine.ts';
import { grade, PARTS, revealCues, revealScript, verdictVoices, type Grade } from '../src/shared/reveal.ts';
import { corePath } from '../src/shared/solver.ts';
import { loadContent } from '../src/shared/validate.ts';
import { allStrings, caseStrings } from '../tools/strings.ts';
import { normalise, phraseLeaks, windowLeaks } from './spoilerScan.ts';

const { pub, sec } = loadContent();
const script = revealScript(pub, sec.endings, sec.solution);
const verdict = script.verdict!;
const [who, how, why] = caseData.questions;
const people = who.people!;

describe('Solve (step 4.1)', () => {
  it('asks who from the eight suspects, then how and why with four options each', () => {
    expect(caseData.questions.map((q) => q.id)).toEqual(PARTS);
    expect(people).toHaveLength(8);
    expect(people.filter((id) => !pub.characters.some((c) => c.id === id))).toEqual([]);
    for (const q of [how, why]) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options!.map((o) => o.id)).size).toBe(4);
    }
  });

  it('the key names real answers', () => {
    expect(Object.keys(verdict.key)).toEqual(['who', 'how', 'why', 'half']); // no coreChain or actAnswers in reveal.json
    expect(verdict.key.who.every((id) => people.includes(id))).toBe(true);
    for (const [q, p] of [[how, 'how'], [why, 'why']] as const) {
      const ids = q.options!.map((o) => o.id);
      expect(ids).toContain(verdict.key[p]);
      expect(verdict.key.half[p].every((id) => ids.includes(id) && id !== verdict.key[p])).toBe(true);
    }
  });

  it('scores every answer combination: one name or more (Gloria, 2026-12-17, 15:58)', () => {
    const picks = Array.from({ length: 2 ** people.length - 1 }, (_, m) => people.filter((_, i) => ((m + 1) >> i) & 1)); // every non-empty set
    expect(picks).toHaveLength(255);
    // Exactly Alfred and Evie is Right; a set with one of them, or both beside an innocent, is Half right; neither is Not quite.
    const want = (w: string[]): Grade => (w.length === 2 && w.includes('alfred') && w.includes('evie') ? 'right'
      : w.some((p) => ['alfred', 'evie'].includes(p)) ? 'half' : 'wrong');
    const wantHow: Record<string, Grade> = { a: 'wrong', b: 'half', c: 'right', d: 'half' };
    const wantWhy: Record<string, Grade> = { a: 'half', b: 'right', c: 'wrong', d: 'wrong' };
    let n = 0;
    for (const w of picks) for (const h of how.options!) for (const y of why.options!) {
      expect(grade(verdict.key, { who: w, how: h.id, why: y.id })).toEqual({ who: want(w), how: wantHow[h.id], why: wantWhy[y.id] });
      n++;
    }
    expect(n).toBe(255 * 16);
    expect(grade(verdict.key, { who: ['alfred', 'evie', 'john'], how: 'c', why: 'b' }).who).toBe('half'); // flagged for Gloria: an innocent accused too
    expect(grade(verdict.key, { who: people, how: 'c', why: 'b' }).who).toBe('half');
    expect(grade(verdict.key, {})).toEqual({ who: 'wrong', how: 'wrong', why: 'wrong' }); // "Just tell me"
  });

  it('Poirot has a line for every part and grade, and a reveal line for every part', () => {
    for (const p of PARTS) {
      expect(Object.keys(verdict.lines[p]).sort()).toEqual(p === 'who' ? ['extra', 'half', 'right', 'wrong'] : ['half', 'right', 'wrong']);
      expect(verdict.right[p]).toMatchObject({ kind: 'speech', speaker: 'poirot', id: `end-right-${p}` });
    }
  });

  it('each row plays the voice of the line it shows: both culprits and an innocent is verdict-who-extra', () => {
    const v = (a: { who?: string[]; how?: string; why?: string }) => verdictVoices(verdict, a, grade(verdict.key, a));
    const k = verdict.key, innocent = people.find((p) => !k.who.includes(p))!;
    expect(v({ who: k.who, how: k.how, why: k.why })).toEqual({ who: 'verdict-who-right', how: 'verdict-how-right', why: 'verdict-why-right' });
    expect(v({ who: [...k.who, innocent] }).who).toBe('verdict-who-extra');
    expect(v({ who: [k.who[0]], how: k.half.how[0] })).toMatchObject({ who: 'verdict-who-half', how: 'verdict-how-half', why: 'verdict-why-wrong' });
  });

  it('the storybook tells one story: no "you were right" line breaks into it, whatever the case', () => {
    let s = newGame(pub, 0);
    for (const a of corePath(pub)) s = apply(pub, s, a, 0).state;
    const base = revealCues(script, s).map((c) => c.id);
    const with_ = (accusation: typeof s.accusation) => revealCues(script, { ...s, accusation }).map((c) => c.id);
    expect(with_({ who: ['evie', 'alfred'], how: 'c', why: 'b', ending: 'reveal' })).toEqual(base);
    expect(with_({ who: ['john'], how: 'a', why: 'c', ending: 'reveal' })).toEqual(base);
    expect(base.filter((id) => id?.startsWith('end-right-'))).toEqual([]);
    expect(base.at(-1)).toBe('end-S4z'); // back in the drawing room, Poirot's closing line ends the telling
    expect(revealCues(script, { ...s, accusation: { who: ['evie', 'alfred'], how: 'c', why: 'b' } }).at(-1)?.wait).toBe(true);
  });


  it('the window texts are collected for translation, and the Verdict with the reveal texts', () => {
    const { pub: P, reveal: R } = allStrings();
    expect(P).toEqual(expect.arrayContaining(caseStrings(caseData)));
    expect(R).toEqual(expect.arrayContaining([...PARTS.flatMap((p) => Object.values(verdict.lines[p])), ...PARTS.map((p) => verdict.right[p].text)]));
  });

  it('the window gives nothing of the secret files away', () => {
    const text = normalise(caseStrings(caseData));
    expect(windowLeaks(text, sec)).toEqual([]);
    expect(phraseLeaks(text, sec)).toEqual([]);
  });

  it('the key and the Verdict stay out of the game bundle: no client file imports the secret files or holds a Verdict line', () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? files(join(dir, d.name)) : d.name.endsWith('.ts') ? [join(dir, d.name)] : []);
    const src = [...files('src/client'), ...files('src/shared')].map((f) => readFileSync(f, 'utf8')).join('\n');
    expect(src).not.toMatch(/(from|import\()\s*['"][^'"]*(content\/secret|solution\.json|endings\.json)/);
    for (const p of PARTS) for (const line of [...Object.values(verdict.lines[p]), verdict.right[p].text]) expect(src).not.toContain(line);
  });
});
