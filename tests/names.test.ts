import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { allStrings } from '../tools/strings.ts';
import { loadContent } from '../src/shared/validate.ts';
import { SUSPECTS, treeName } from '../src/shared/tree.ts';
import { strings } from './spoilerScan.ts';
import { BANNED, firstNames, unquoted } from './fixtures/names.ts';

// Gloria, 2026-12-17, 15:58 (corrects 12:37): first names or jobs in speech, lines, the map and quick references; official
// records (Who's who) and documents (labels, the will, the parcel book, letters' formal parts) keep full names. So the old
// forms may stand in a document's text (docText), inside the quotation marks of an evidence text, and in Who's who's names.
const { pub } = loadContent();
const json = (f: string): unknown => JSON.parse(readFileSync(f, 'utf8'));
// Gloria (2026-12-18, the review's intro edits): the intro introduces Emily Inglethorp and Evie Howard by full name once, in
// intro-1b-1 and intro-2b-1 (and their translations). Only those two lines may carry the old forms in speech.
const INTRO_FULL = ['intro/intro-1b-1', 'intro/intro-2b-1'].map((id) => Object.values(pub.cues).flat().find((c) => c.id === id)!.text);
const INTRO_OK = new Set([...INTRO_FULL, ...['content/i18n/nl.json', 'content/i18n/zh.json']
  .flatMap((f) => INTRO_FULL.map((t) => (JSON.parse(readFileSync(f, 'utf8')) as Record<string, string>)[t]).filter(Boolean))]);
const hits = (texts: string[]) => [...new Set(texts.filter((t) => BANNED.test(t) && !INTRO_OK.has(t)))];
const FULL = SUSPECTS.flatMap((b) => b.name ?? []);
const texts = pub.evidence.flatMap((e) => e.states.map((s) => s.text));
const docs = pub.evidence.flatMap((e) => e.docText ?? []);
/** A record or a document, or a part of one (tools/strings.ts cuts texts at their page breaks); evidence texts are checked whole. */
const record = (s: string) => FULL.includes(s) || [...docs, ...texts].some((d) => d.includes(s));

describe('names', () => {
  it('the check knows the old forms and lets the two exceptions through', () => {
    for (const t of ['Mrs Inglethorp', 'Mr Inglethorp', 'Miss Howard', 'Evelyn', 'Mrs Cavendish', 'Miss Cynthia', 'Cynthia Murdoch',
      'Mr John', 'Monsieur Lawrence', 'Mr L. Cavendish', 'Mary Cavendish', 'mevrouw Cavendish', 'juffrouw Cynthia', 'John 先生', 'Cavendish 太太'])
      expect(BANNED.test(t), t).toBe(true);
    for (const t of ['Dr Bauerstein', 'She is dead, Mr Cavendish.', 'The late Mr Cavendish', 'Cavendish 先生', 'Mrs Raikes', 'my dear Mr W', 'Madame had her cocoa'])
      expect(BANNED.test(t), t).toBe(false);
    expect(firstNames('Do Miss Howard and Mr Inglethorp get on?')).toBe('Does Evie get on with Alfred?');
  });
  it('a quotation is cut out of an evidence text, in any language, and nothing else', () => {
    expect(unquoted("A label: 'Mrs Inglethorp's Bedroom' and Emily's bell.")).toBe("A label:  and Emily's bell.");
    expect(unquoted("Er staat: 'tegen zessen 's avonds, Mr Inglethorp.' Daarna")).toBe('Er staat:  Daarna');
    expect(unquoted('标签：“Inglethorp 夫人。”上面')).toBe('标签：上面');
    expect(unquoted('Alfred said so.')).toBe('Alfred said so.');
  });
  it("no old form in the public content, outside documents and Who's who", () => {
    const files = readdirSync('content/public').filter((f) => f.endsWith('.json') && f !== 'evidence.json');
    expect(hits(files.flatMap((f) => strings(json(`content/public/${f}`))))).toEqual([]);
    const ev = pub.evidence.map(({ docText: _d, states, ...e }) => ({ ...e, states: states.map((s) => ({ ...s, text: unquoted(s.text) })) }));
    expect(hits(strings(ev))).toEqual([]);
  });
  it("no old form in the reveal or in any string tools/strings.ts collects, outside documents and Who's who", () => {
    const { pub: p, reveal } = allStrings();
    expect(hits([...p, ...reveal].filter((s) => !record(s)))).toEqual([]);
    expect(hits(strings(json('content/secret/endings.json')))).toEqual([]);
  });
  it("no old form in the translations, outside documents and Who's who", () => {
    for (const f of ['content/i18n/nl.json', 'content/i18n/zh.json', 'content/secret/i18n/nl.json', 'content/secret/i18n/zh.json']) {
      const table = json(f) as Record<string, string>;
      const shown = Object.entries(table).filter(([en]) => !record(en)).map(([, tr]) => tr);
      expect(hits([...shown, ...texts.flatMap((t) => (table[t] ? [unquoted(table[t])] : []))]), f).toEqual([]);
    }
  });
  it("name labels are a first name or a job; Poirot is Poirot; Who's who and documents carry full names", () => {
    expect(pub.characters.map((c) => c.name)).toEqual(['Emily', 'Poirot', 'Alfred', 'Evie', 'John', 'Mary', 'Lawrence', 'Cynthia',
      'Dr Bauerstein', 'Dorcas', 'Manning', 'The cook']);
    expect(['emily', 'alfred', 'evie', 'john', 'mary', 'lawrence', 'cynthia'].map((id) => treeName(pub, SUSPECTS.find((b) => b.id === id)!)))
      .toEqual(['Emily Inglethorp', 'Alfred Inglethorp', 'Evelyn (Evie) Howard', 'John Cavendish', 'Mary Cavendish', 'Lawrence Cavendish', 'Cynthia Murdoch']);
    const doc = (id: string) => pub.evidence.find((e) => e.id === id)!.docText!;
    expect(doc('E24')).toContain('Emily Agnes Inglethorp, wife of Alfred Inglethorp');
    expect(doc('E31')).toContain('Mr L. Cavendish');
    expect(doc('E13')).toContain('Mrs Inglethorp');
  });
});
