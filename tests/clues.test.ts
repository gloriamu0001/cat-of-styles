import { describe, expect, it } from 'vitest';
import { loadContent, validate } from '../src/shared/validate.ts';

const { pub, sec } = loadContent();

// Cards that stay whole: Poirot speaks in them (a cat subtitle cannot carry a person's words), and E36's planted
// state, which tests/cues.test.ts pins without subtitles. Documents keep their card too: the page is the find.
const KEEP_CARD = ['E15', 'E16:1', 'E17', 'E24', 'E26', 'E36:1'];

describe('clue words and cat subtitles', () => {
  it('every text with a hidden meaning has clue words', () => {
    for (const id of Object.keys(sec.hidden)) expect(sec.clues[id]?.length, id).toBeGreaterThan(0);
  });

  it('every room has a first-visit subtitle', () => {
    for (const a of pub.areas) expect(a.subtitle, a.id).toBeTruthy();
  });

  it('every find the cat tells alone has subtitles', () => {
    for (const e of pub.evidence) {
      if (e.document) continue;
      e.states.forEach((s, i) => {
        if (KEEP_CARD.includes(e.id) || KEEP_CARD.includes(`${e.id}:${i}`)) return;
        expect(s.subtitles?.length, `${e.id} state ${i}`).toBeGreaterThan(0);
      });
    }
  });

  it('the real content passes the clue-word and subtitle checks', () => {
    expect(validate(pub, sec).filter((x) => /clue word|subtitle|clues:/.test(x))).toEqual([]);
  });
});
