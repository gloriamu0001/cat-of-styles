import { describe, expect, it } from 'vitest';
import { lineCues, sceneCues } from '../src/shared/cues.ts';
import { entryName } from '../src/shared/text.ts';
import { SUSPECTS } from '../src/shared/tree.ts';
import { loadContent } from '../src/shared/validate.ts';
import { allStrings, checkTranslation, literalKeys, mergeInto } from '../tools/strings.ts';

const { pub } = loadContent();
const { pub: P, reveal: R } = allStrings();

describe('strings', () => {
  it('finds t() literals, and only literals', () =>
    expect(literalKeys("t('Notebook'); t(\"Map\"); t(`Dates`); t(name); t(`${a} b`); t('Don\\'t')")).toEqual(['Notebook', 'Map', 'Dates', "Don't"]));
  it('lists the texts a player reads', () => {
    const e36 = pub.evidence.find((e) => e.id === 'E36')!;
    expect(P).toEqual(expect.arrayContaining([pub.areas[0].name, e36.name, ...e36.states.flatMap((s) => s.subtitles ?? []),
      pub.acts[0].title, pub.hints[0].soft, pub.intro.howToPlay, ...pub.cues.wake.map((c) => c.text),
      pub.cues['how:stuck'][0].text, entryName(pub, 'S4'), 'Notebook', 'Tell Poirot']));
  });
  it('names the garden scene by its place, not by the guilty pair (Gloria, 2026-12-17)', () =>
    expect([entryName(pub, 'S4'), entryName(pub, 'S2')]).toEqual(['Overheard in the garden', 'Overheard: Lawrence and Cynthia']));
  it('lists each part of a line as it is played', () => {
    for (const l of pub.lines.filter((x) => x.tier === 'core')) expect(P).toEqual(expect.arrayContaining(lineCues(pub, l.id).map((c) => c.text)));
    for (const s of pub.scenes.filter((x) => x.tier === 'core')) expect(P).toEqual(expect.arrayContaining(sceneCues(pub, s.id).map((c) => c.text)));
  });
  it('lists sniff texts, topics and the Suspects roles', () => expect(P).toEqual(expect.arrayContaining([
    ...pub.characters.flatMap((c) => (c.sniff ?? []).map((x) => x.text)),
    ...pub.lines.filter((l) => l.tier === 'core').map((l) => l.topic), ...SUSPECTS.map((b) => b.short)])));
  it('leaves out Extra items, ids and file paths', () => {
    const core = new Set(pub.evidence.filter((e) => e.tier === 'core').map((e) => e.name));
    expect(pub.evidence.filter((e) => e.tier === 'extra' && !core.has(e.name)).map((e) => e.name).filter((n) => P.includes(n))).toEqual([]);
    expect(P.filter((s) => /^images\/|\.(png|mp3|mp4)$|^[A-Z]{1,2}\d+[a-z]?$/.test(s))).toEqual([]);
  });
  it('keeps the reveal texts apart', () => {
    expect(R).toContain('My little colleague found more than you know.');
  });
  it('checks the marks a translation must keep', () => {
    expect(checkTranslation('You play {cat}.', 'Je speelt {cat}.')).toBeUndefined();
    expect(checkTranslation('You play {cat}.', 'Je speelt Crumpet.')).toMatch(/\{cat\}/);
    expect(checkTranslation('a\n\n---\n\nb', 'a b')).toMatch(/---/);
    expect(checkTranslation('*He nods.* Yes.', 'Ja.')).toMatch(/\*/);
    expect(checkTranslation('Map', ' ')).toBe('empty');
    expect(checkTranslation('{found} of {total}', '{total} / {found}')).toBeUndefined();
    expect(checkTranslation('{found} of {total}', '{found} van {totaal}')).toBe('placeholders: {found} {total} → {found} {totaal}');
    expect(checkTranslation('Act {n}', 'Bedrijf')).toMatch(/placeholders/);
  });
  it('merge keeps good entries, rejects bad ones and drops stale keys', () => {
    const r = mergeInto({ Old: 'Oud' }, { Map: 'Kaart', Nope: 'Nee', 'You play {cat}.': 'Je speelt Crumpet.' }, ['Map', 'You play {cat}.']);
    expect(r.dict).toEqual({ Map: 'Kaart' });
    expect(r.rejected.map((x) => [x.en, x.why])).toEqual([['Nope', 'unknown'], ['You play {cat}.', '{cat}: 1 → 0']]);
    expect(r.stale).toBe(1);
  });
});
