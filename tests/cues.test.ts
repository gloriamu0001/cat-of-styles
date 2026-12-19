import { describe, expect, it } from 'vitest';
import type { GameState } from '../src/shared/content.ts';
import { apply, newGame, route } from '../src/shared/engine.ts';
import { arrival, arrivalCues, captionPieces, enterAction, eventCues, findCues, holdSeconds, lineCues, pieceTimes, portraitName, sceneCues, segments, spoken, voiced } from '../src/shared/cues.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub, sec } = loadContent();
const words = (t: string) => t.split(/\s+/).filter(Boolean);

describe('captions', () => {
  it('cuts a line at its cat lines and keeps them (stage 8: no stage directions)', () => {
    expect(segments('<cat>He looks at the despatch-case.</cat> Her private papers. <cat>He locks the case.</cat> These will open her desk.')).toEqual([
      { cat: true, text: 'He looks at the despatch-case.' }, { cat: false, text: 'Her private papers.' },
      { cat: true, text: 'He locks the case.' }, { cat: false, text: 'These will open her desk.' },
    ]);
    expect(spoken('<cat>He looks at the despatch-case.</cat> Her private papers.')).toBe('Her private papers.');
    expect(segments(pub.lines.find((l) => l.id === 'PO2')!.text)[0]).toEqual({ cat: true, text: 'Poirot sets the spill vases on the mantelpiece in a perfect row.' });
  });
  it('no stage direction is left in content: no *…* outside **bold** marks', () => {
    const all = [...pub.lines.map((l) => l.text), ...pub.scenes.flatMap((s) => s.beats.map((b) => b.text)), ...Object.values(pub.cues).flat().map((c) => c.text),
      pub.intro.wake, pub.intro.drawer, pub.intro.opening];
    expect(all.filter((t) => /\*[^*]/.test(t.replace(/\*\*/g, '')))).toEqual([]);
  });
  it('every fixed line and scene beat splits into pieces of at most 12 words and loses no word', () => {
    for (const l of [...pub.lines, ...pub.scenes.flatMap((sc) => sc.beats.map((b, i) => ({ id: `${sc.id}-${i + 1}`, text: b.text })))]) {
      const segs = segments(l.text);
      expect(segs.map((x) => x.text).join(' '), l.id).toBe(l.text.replace(/\*\*|<\/?cat>/g, ' ').replace(/\s+/g, ' ').trim());
      for (const x of segs) {
        const pieces = captionPieces(x.text);
        expect(pieces.every((p) => words(p).length <= 12), l.id).toBe(true);
        expect(pieces.join(' '), l.id).toBe(x.text);
      }
    }
  });
  it('cuts a long sentence after a comma or colon, else not after a small word, and leaves no piece under 3 words', () => {
    expect(captionPieces('Not that it means much: every door key in that passage fits every lock.')).toEqual(['Not that it means much:', 'every door key in that passage fits every lock.']);
    expect(captionPieces("It is opened before him and the family's lawyer, or not at all.")).toEqual(["It is opened before him and the family's lawyer,", 'or not at all.']);
    expect(captionPieces('The doctor has put his seal across this lock for the coroner, mon chat.')).toEqual(['The doctor has put his seal', 'across this lock for the coroner, mon chat.']);
    expect(captionPieces("'Bury the hatchet once and for all,' she says to him at the breakfast table.")).toEqual(["'Bury the hatchet once and for all,'", 'she says to him at the breakfast table.']);
    expect(captionPieces("I'd rather hush it up if I could.' After that she sat writing letters till supper.")).toEqual(["I'd rather hush it up if I could.'", 'After that she sat writing letters till supper.']);
    for (const l of [...pub.lines, ...pub.scenes.flatMap((sc) => sc.beats)]) {
      for (const x of segments(l.text).filter((x) => !x.cat)) {
        for (const sentence of x.text.split(/(?<=[.!?…]["'”’)]*)\s+/)) {
          const pieces = captionPieces(sentence);
          if (pieces.length > 1) expect(pieces.every((p) => words(p).length >= 3), sentence).toBe(true);
        }
      }
    }
  });
  it("keeps PO2's cat line as one piece", () => {
    const po2 = segments(pub.lines.find((l) => l.id === 'PO2')!.text)[0];
    expect(captionPieces(po2.text)).toEqual([po2.text]);
  });
  it('Enter released early is next; Enter held for a second is skip', () => {
    expect(enterAction(300, true)).toBe('next');
    expect(enterAction(999, false)).toBeUndefined();
    expect(enterAction(1000, false)).toBe('skip');
    expect(enterAction(1500, true)).toBe('skip');
  });
  it('shares the voice time by words', () => {
    expect(pieceTimes(['one two three', 'four'], 8)).toEqual([6, 2]);
  });
  it('holds a cue without a voice by its length', () => {
    expect(holdSeconds({ kind: 'cat', text: 'My drawer.' })).toBe(2);
    expect(holdSeconds({ kind: 'cat', text: 'a b c d e f g h i j k l' })).toBe(4);
    expect(holdSeconds({ kind: 'speech', text: 'a b c d e' })).toBe(2);
    expect(holdSeconds({ kind: 'speech', text: 'a b c d e' }, 3.5)).toBe(3.5);
    expect(holdSeconds({ kind: 'title', text: 'x', seconds: 5 })).toBe(5);
  });
});

describe('cue builders', () => {
  const s: GameState = { ...newGame(pub, 0), area: 'A10', poirot: 'A10', flags: ['visited:A10'] }; // the old start, John's room: these trips begin there
  it('a line becomes one speech cue with its portrait', () => {
    expect(lineCues(pub, 'JC1')).toEqual([{ kind: 'speech', id: 'JC1', speaker: 'john', text: pub.lines.find((l) => l.id === 'JC1')!.text, image: 'images/portrait/john.png' }]);
  });
  it("a cat line inside a line becomes the cat's own cue, the speaker's voice ids stay, and the clue in it is delivered", () => {
    const po2 = lineCues(pub, 'PO2');
    expect(po2.map((c) => [c.kind, c.id])).toEqual([['cat', undefined], ['speech', 'PO2']]);
    expect(po2[0].text).toContain('in a perfect row');
    expect(lineCues(pub, 'PO3').map((c) => [c.kind, c.id])).toEqual([['cat', undefined], ['speech', 'PO3-1'], ['cat', undefined], ['speech', 'PO3-2']]);
    for (const id of ['PO2', 'PO3']) for (const w of sec.clues[id]) expect(lineCues(pub, id).map((c) => c.text).join(' ').toLowerCase()).toContain(w.toLowerCase());
  });
  it('a replay from the notebook shows the full card, not the subtitles', () => {
    expect(findCues(pub, s, 'E36', true)).toEqual([]);
  });
  it('arriving: a call answered plays the event and nothing else; a first visit plays the subtitle; a repeat visit plays nothing', () => {
    const call = { ...s, act: 4, area: 'A01', flags: [...s.flags, 'EV2', 'visited:A01', 'visited:A02'] };
    const inRoom = apply(pub, call, { type: 'travel', area: 'A02' }, 0);
    expect(arrival(pub, call, inRoom.state)).toEqual({ event: 'EV2' });
    expect(inRoom.state.notebook).not.toContain('E07');   // the bay rum smell enters the notebook only with the forced despatch-case
    expect(eventCues(pub, 'EV2').some((c) => c.kind === 'cat' && c.text.includes('bay rum'))).toBe(true);
    const first = apply(pub, s, { type: 'travel', area: 'A09' }, 0);
    expect(arrival(pub, s, first.state)).toEqual({ cues: arrivalCues(pub, 'A09') });
    const back = apply(pub, first.state, { type: 'travel', area: 'A10' }, 0);
    expect(arrival(pub, first.state, back.state)).toBeUndefined();
    const noSubtitle = { ...pub, areas: pub.areas.map((a) => ({ ...a, subtitle: undefined })) };
    expect(arrival(noSubtitle, s, first.state)).toEqual({ card: noSubtitle.areas.find((a) => a.id === 'A09') });
  });
  it('one-click travel: the arrival of each trip on the route shows every first visit on the way', () => {
    // Room.map plays arrive() per trip (walkTo's `each`), with that trip's before and after state; this is that loop without the server.
    const shown: string[] = [];
    const keys = { ...s, notebook: ['JC1'] }; // Emily's bedroom opens with John's keys (gate 1)
    let at = keys;
    for (const area of route(pub, keys, 'A02')) {
      const next = apply(pub, at, { type: 'travel', area }, 0).state;
      const a = arrival(pub, at, next);
      if (a && 'cues' in a) shown.push(area);
      at = next;
    }
    expect(shown).toEqual(['A09', 'A01', 'A02']);
    expect(arrival(pub, keys, at)).toEqual({ cues: arrivalCues(pub, 'A02') }); // one arrival for the whole trip shows the last room only
  });
  it('a scene becomes one cue per beat, numbered from 1', () => {
    const c = sceneCues(pub, 'S1');
    expect(c).toHaveLength(pub.scenes.find((x) => x.id === 'S1')!.beats.length);
    expect(c[0]).toMatchObject({ kind: 'speech', id: 'S1-1', speaker: 'mary' });
  });
  it("a beat without a speaker is the cat's line", () => {
    const s4 = sceneCues(pub, 'S4');
    expect(s4.slice(-2).map((c) => c.kind)).toEqual(['cat', 'cat']);
    expect(s4.at(-1)!.text).toContain('bay rum and boot polish');
    expect(s4.at(-1)!.text).not.toMatch(/of him|share a roof/); // the smell, not the conclusion (review fix S5)
  });
  it('a find plays the subtitles of the current state, and the last one waits', () => {
    const c = findCues(pub, s, 'E36');
    expect(c.map((x) => x.text)).toEqual(['My drawer. Nothing in it but wool. There never is.']);
    expect(c.at(-1)).toMatchObject({ kind: 'cat', wait: true, image: 'images/evidence/E36-before.png' }); // the state's own close-up
    expect(findCues(pub, { ...s, flags: [...s.flags, 'EV1'] }, 'E36')).toEqual([]); // the planted state has no subtitles yet: the card shows
  });
  it('an event without a cue list plays its steps as sound captions', () => {
    expect(eventCues(pub, 'EV1').map((c) => c.kind)).toEqual(['sound', 'sound', 'sound']);
    expect(eventCues(pub, 'EV2')).toBe(pub.cues.EV2);
  });
  it('voiced() lists every line once and skips stage-direction-only text', () => {
    const ids = voiced(pub).map((v) => v.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['JC1', 'PO2', 'PO3-1', 'PO3-2', 'S1-1', 'OP2', `${pub.hints[0].id}-soft`, `${pub.hints[0].id}-firm`]) expect(ids, id).toContain(id);
    expect(voiced(pub).every((v) => v.text.length > 0 && !v.text.includes('*') && !v.text.includes('perfect row'))).toBe(true);
  });
});

describe('who is who before the film', () => {
  it('names the person of a missing portrait, and nobody for any other picture', () => {
    expect(portraitName(pub, 'images/portrait/emily.png')).toBe('Emily');
    expect(portraitName(pub, 'images/film/keys.png')).toBe('');
    expect(portraitName(pub, undefined)).toBe('');
  });
});
