import { describe, expect, it } from 'vitest';
import type { Cue } from '../src/shared/content.ts';
import { bubbleAt, cutsceneWaits, framed, placeOf, voicePath } from '../src/client/cueRun.ts';
import { narratorFile } from '../src/shared/cues.ts';

describe('voicePath', () => {
  it("a cat cue's voice file is narratorFile(text)", () => expect(voicePath({ kind: 'cat', text: 'My drawer.' })).toBe(narratorFile('My drawer.')));
  it("a speech cue's voice file is voices/<id>.mp3, or the caller's", () => {
    expect(voicePath({ kind: 'speech', id: 'JC1', speaker: 'john', text: 'x' })).toBe('voices/JC1.mp3');
    expect(voicePath({ kind: 'speech', id: 'end-R21', speaker: 'poirot', text: 'x' }, (id) => `reveal/${id}.mp3`)).toBe('reveal/end-R21.mp3');
  });
  it('no voice for other kinds, or for a speech cue without an id', () => {
    for (const c of [{ kind: 'title', text: 'x' }, { kind: 'action', text: 'x' }, { kind: 'speech', speaker: 'john', text: 'x' }] as Cue[]) expect(voicePath(c)).toBeUndefined();
  });
});

describe('cutsceneWaits', () => {
  it('a cutscene waits on its last line, so a late tap never reaches the room (playtest: the drawer re-opened)', () => {
    const film = { kind: 'cat' as const, text: 'a', image: 'images/film/banisters.png' };
    const talk = { kind: 'cat' as const, text: 'b' };
    expect(cutsceneWaits([film, talk], true).map((c) => !!c.wait)).toEqual([false, true]);
    expect(cutsceneWaits([talk, talk], true)).toEqual([talk, talk]); // no picture: the room stays in view
    expect(cutsceneWaits([film, talk], true, true)).toEqual([film, talk]); // Replay and Go on wait already
    const room = { kind: 'cat' as const, text: 'c', image: 'images/room/A10.png' };
    expect(cutsceneWaits([room], true)).toEqual([room]); // the room's own picture is not framed in the room
  });
});

describe('framed', () => {
  it("a clip or a picture is framed; the speaker's own portrait is not", () => {
    expect(framed({ kind: 'speech', speaker: 'john', text: 'x', image: 'images/portrait/john.png' }, false)).toBe(false);
    expect(framed({ kind: 'speech', speaker: 'john', text: 'x', image: 'images/film/keys.png' }, false)).toBe(true);
    expect(framed({ kind: 'sound', text: 'x', clip: 'clips/a.mp4' }, true)).toBe(true);
    expect(framed({ kind: 'cat', text: 'x' }, false)).toBe(false);
  });
  it("the cat introducing a person frames the portrait; a stage direction inside a line does not", () => {
    expect(framed({ kind: 'cat', text: 'x', image: 'images/portrait/emily.png' }, false)).toBe(true);
    expect(framed({ kind: 'action', text: 'x', image: 'images/portrait/john.png' }, true)).toBe(false); // as lineCues makes it
  });
  it("in the room, the room's picture is not framed; elsewhere it is", () => {
    const c: Cue = { kind: 'cat', text: 'x', image: 'images/room/A02.png' };
    expect(framed(c, true)).toBe(false);
    expect(framed(c, false)).toBe(true);
  });
});
describe('placeOf', () => {
  const at = { x: 900, y: 600 };
  it('the cat talks from a bubble at the cat, else from a subtitle', () => {
    expect(placeOf({ kind: 'cat', text: 'x' }, false, at)).toBe('bubble');
    expect(placeOf({ kind: 'cat', text: 'x' }, true, at)).toBe('subtitle');
    expect(placeOf({ kind: 'cat', text: 'x' }, false, undefined)).toBe('subtitle');
  });
  it('a speaker in the room talks from a bubble; one you cannot see from a subtitle', () => {
    const s: Cue = { kind: 'speech', id: 'X', speaker: 'john', text: 'x' };
    expect(placeOf(s, false, at)).toBe('bubble');
    expect(placeOf(s, false, undefined)).toBe('subtitle');
    expect(placeOf(s, true, at)).toBe('subtitle');
  });
  it('titles, sounds, stage directions and tips keep the band', () => {
    for (const kind of ['title', 'sound', 'action', 'tip'] as const) expect(placeOf({ kind, text: 'x' }, false, at)).toBe('band');
  });
});
describe('bubbleAt', () => {
  const menu = { left: 1600, bottom: 100 };
  it('above and beside the head, on the side with more room', () => {
    expect(bubbleAt({ x: 700, y: 600 }, 480, 150, menu)).toEqual({ x: 716, y: 434 });
    expect(bubbleAt({ x: 1200, y: 600 }, 480, 150, menu)).toEqual({ x: 704, y: 434 });
  });
  it('stays inside the page', () => {
    expect(bubbleAt({ x: 1700, y: 600 }, 480, 150, menu).x).toBe(1204);
    expect(bubbleAt({ x: 1900, y: 100 }, 480, 150, { left: 1920, bottom: 0 })).toEqual({ x: 1404, y: 24 });
  });
  it('keeps clear of the menu', () => expect(bubbleAt({ x: 1800, y: 200 }, 480, 150, menu)).toEqual({ x: 1304, y: 116 }));
});
