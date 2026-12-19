import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cardColumn, cardContent } from '../src/client/cueRun.ts';
import { apply, newGame } from '../src/shared/engine.ts';
import { notebookSlots } from '../src/client/panels/model.ts';
import { paginate } from '../src/shared/text.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();
const count = (t: string) => t.split(/\s+/).filter(Boolean).length;
// 12 sentences of 15 words each: 180 words, no line breaks.
const SENTENCES = Array.from({ length: 12 }, (_, i) => `Sentence ${i} has exactly fifteen words in it, so all the pages can fill up.`);

describe('paginate', () => {
  it('paginate keeps pages within 70 words', () => {
    const long = SENTENCES.join(' ');
    const oneHuge = Array.from({ length: 150 }, (_, i) => `w${i}`).join(' ') + '.'; // one sentence that cannot fit
    for (const text of [long, oneHuge, pub.intro.opening]) {
      const pages = paginate(text);
      expect(pages.length).toBeGreaterThan(0);
      for (const p of pages) expect(count(p)).toBeLessThanOrEqual(70);
      expect(pages.join(' ').split(/\s+/).filter((w) => w !== '---')).toEqual(text.split(/\s+/).filter((w) => w !== '---'));
    }
    expect(paginate(long, 30).every((p) => count(p) <= 30)).toBe(true);
  });

  it('paginate never splits mid-sentence when a sentence fits', () => {
    const pages = paginate(SENTENCES.join(' '));
    expect(pages.length).toBe(3); // four 15-word sentences (60 words) per page
    for (const p of pages) expect(p).toMatch(/^Sentence \d+ .*\.$/);
    // A sentence ending in a closing quote still counts as a sentence end.
    const quoted = `${SENTENCES.slice(0, 3).join(' ')} He said, "Wait here, all of you, and do not move until I return." ${SENTENCES[3]}`;
    expect(paginate(quoted)).toEqual([SENTENCES.slice(0, 3).join(' ') + ' He said, "Wait here, all of you, and do not move until I return."', SENTENCES[3]]);
  });

  it('paginate honours explicit page breaks', () => {
    expect(paginate('One.\n\n---\n\nTwo.')).toEqual(['One.', 'Two.']);
    expect(paginate('A short line.\nAnother line.\n\nA paragraph.')).toEqual(['A short line.\nAnother line.\n\nA paragraph.']);
    const pages = paginate(pub.intro.opening);
    expect(pages.length).toBeGreaterThanOrEqual(pub.intro.opening.split('\n\n---\n\n').length);
    expect(pages[0].startsWith('Styles Court, Essex.')).toBe(true);
    expect(pages.at(-1)).toBe('"Ah. A witness who goes everywhere and says nothing. You and I, mon chat, will work together."');
  });
});

describe('shell text', () => {
  it('how to play and the title caption come from content, not code', () => {
    // The OP16 sentence and "press Reveal" are dropped (Gloria, 2026-12-17).
    expect(pub.intro.howToPlay).not.toMatch(/on record|Reveal/);
    expect(pub.intro.howToPlay).toContain('Stuck? Press Hint.');
    expect(pub.intro.howToPlay).toContain('{cat}');
    expect(pub.intro.titleCaption.length).toBeGreaterThan(0);
    const scenes = ['Opening', 'Title'].map((f) => readFileSync(`src/client/scenes/${f}.ts`, 'utf8')).join('\n');
    expect(scenes).toContain('intro.titleCaption');
    for (const name of ['on record', 'Poirot', 'drawing-room', 'Styles Court', pub.intro.catName]) expect(scenes).not.toContain(name);
  });
});

describe('evidence card', () => {
  const s = newGame(pub, 0);
  it("a first find: close-up, name, and only the cat's first line, without a picture or a wait (step 2.4)", () => {
    const c = cardContent(pub, s, 'E05');
    const e = pub.evidence.find((x) => x.id === 'E05')!;
    expect(c.image).toBe('images/evidence/E05.png');
    expect(c.title).toBe(e.name);
    expect(c.cues).toEqual([{ kind: 'cat', text: e.states[0].subtitles![0] }]);
  });
  it('a replay, or an item without subtitles, shows its text and plays nothing', () => {
    expect(cardContent(pub, s, 'E05', true).cues).toEqual([]);
    const c = cardContent(pub, s, 'E14');
    expect(c.cues).toEqual([]);
    expect(c.text).toMatch(/^Behind the water jug/);
    expect(c.smells).toEqual(['bitter']);
  });
  it("a first find shows its text beside the cat's lines, so the card is never empty (E36, the playtest)", () => {
    const c = cardContent(pub, s, 'E36');
    expect(c.cues.length).toBeGreaterThan(0);
    expect(c.text).toMatch(/^John's bottom drawer, your own bed/);
    expect(c.text).not.toMatch(/this morning/); // the cat never reached its bed (the intro)
    for (const e of pub.evidence.filter((x) => x.tier === 'core')) for (const st of e.states) expect(st.text, e.id).toBeTruthy();
  });
  it('a planted change shows only once the cat looks again (E36, E35, E07: the install review)', () => {
    for (const [id, ability, plant] of [['E36', 'squeeze', 'EV1'], ['E35', 'squeeze', 'EV1'], ['E07', 'inspect', 'EV2']] as const) {
      const states = pub.evidence.find((e) => e.id === id)!.states;
      const seen = apply(pub, s, { type: 'use', item: id, ability }, 0).state;
      const planted = { ...seen, flags: [...seen.flags, 'PO3', plant] };
      const slot = (st: typeof s) => notebookSlots(pub, st).find((x) => x.id === id)!.image;
      expect([cardContent(pub, planted, id).image, slot(planted)], id).toEqual([states[0].image, states[0].image]);
      expect(cardContent(pub, planted, id).text, id).toBe(states[0].text);
      const again = apply(pub, planted, { type: 'use', item: id, ability }, 0).state;
      expect([cardContent(pub, again, id).image, slot(again)], id).toEqual([states.at(-1)!.image, states.at(-1)!.image]);
    }
  });
  it("Poirot's seal counts as seen: after PO2-PO3 the notebook shows the sealed case and the tidy row", () => {
    // The cat found E07 (key in the lock) and E16 (untidy) before John's greeting; Poirot then seals the case in front of it.
    const before = { ...s, area: 'A01', notebook: [...s.notebook, 'E07', 'E16', 'JC1'], flags: [...s.flags, 'seen:E07:0', 'seen:E16:0'] };
    const after = apply(pub, apply(pub, before, { type: 'travel', area: 'A02' }, 0).state, { type: 'call' }, 0).state; // the seal waits for Poirot
    expect(after.flags).toEqual(expect.arrayContaining(['PO3', 'seen:E07:1', 'seen:E16:1']));
    for (const id of ['E07', 'E16']) {
      const states = pub.evidence.find((e) => e.id === id)!.states;
      expect(cardContent(pub, after, id).text, id).toBe(states[1].text);
    }
  });
  it('the text is one column: page breaks become paragraphs, every word kept', () => {
    const c = cardContent(pub, s, 'E05', true);
    const col = cardColumn(c.text);
    expect(col).not.toContain('---');
    expect(col.split(/\s+/)).toEqual(c.text.replace(/\*/g, '').split(/\s+/).filter((w) => w !== '---'));
    expect(cardColumn('One *two*.\n\n---\n\nThree.')).toBe('One two.\n\nThree.');
  });
  it('an item with a document carries its paper; one without has none', () => {
    expect(cardContent(pub, s, 'E14').paper).toEqual({ hand: 'print', text: pub.evidence.find((e) => e.id === 'E14')!.docText });
    expect(cardContent(pub, s, 'E05').paper).toBeUndefined();
    expect(cardContent(pub, s, 'E14').facts).toContain('12 doses');
  });
});
