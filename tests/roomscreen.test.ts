import { describe, expect, it } from 'vitest';
import { layoutFor, ROOMS } from '../src/client/rooms.ts';
import { nextScene, noticeText, roomFiles, roomsOpened, smellsBy } from '../src/client/roomScreen.ts';
import type { GameState } from '../src/shared/content.ts';
import { apply, current, newGame, smellId } from '../src/shared/engine.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();
const at = (area: string, s: Partial<GameState>): GameState => ({ ...newGame(pub, 0), area, poirot: area, ...s }); // Poirot with the cat unless a test moves him

describe('room pictures', () => {
  it('every room loads its own pictures, A09 and A10 included', () => {
    const files = roomFiles(pub, null);
    for (const f of ['images/room/A09.png', 'images/room/A10.png', 'images/object/A02-main-E13-open.png', 'images/object/A02-main-E05-floor.png']) expect(files).toContain(f);
    for (const a of pub.areas) expect(files).toContain(layoutFor(pub, a.id).background);
    expect(new Set(files).size).toBe(files.length);
  });
  it("a picture with file '' draws nothing and is never loaded: the A10 drawer shut at EV1, open again once planted", () => {
    const pics = ROOMS.A10.hotspots.find((h) => h.item === 'E36')!.pictures;
    const crack = current(pics, at('A10', {}))!.file;
    expect(crack).toBeTruthy();
    expect(current(pics, at('A10', { flags: ['EV1'] }))!.file).toBe('');
    expect(current(pics, at('A10', { flags: ['EV1', 'E36:planted'] }))!.file).toBe(crack);
    expect(roomFiles(pub, null)).not.toContain('');
  });
  it('the room preloads itself and the rooms it connects to; the rest wait for the background fetch', () => {
    const near = roomFiles(pub, 'A10'); // the opening room: A10 and A09 only
    expect(near).toContain('images/room/A10.png');
    expect(near).toContain('images/room/A09.png');
    expect(near).not.toContain('images/room/A01.png');
    expect(roomFiles(pub, 'A02')).toContain('images/object/A02-main-E13-open.png');
    for (const a of pub.areas) for (const f of roomFiles(pub, a.id)) expect(roomFiles(pub, null)).toContain(f);
  });
  it('a phone preloads its room alone', () => {
    const alone = roomFiles(pub, 'A10', true);
    expect(alone).toContain('images/room/A10.png');
    expect(alone).not.toContain('images/room/A09.png');
    for (const f of alone) expect(roomFiles(pub, 'A10')).toContain(f);
  });
  it('before any state, every room loads', () => {
    expect(roomFiles(pub)).toEqual(roomFiles(pub, null));
  });
});

describe('overheard scenes', () => {
  // R4: a private scene plays only while Poirot is away; he waits in the Cavendish rooms here.
  const away = (area: string, s: Partial<GameState>) => at(area, { poirot: 'A10', ...s });
  it('offers the scene in its room once its condition holds, until it is heard', () => {
    expect(nextScene(pub, away('A09', { act: 2, notebook: ['JC1'] }))).toBe('S1');
    expect(nextScene(pub, away('A09', { act: 2, notebook: ['JC1', 'S1'] }))).toBeUndefined();
    expect(nextScene(pub, away('A09', { act: 1, notebook: ['JC1'] }))).toBeUndefined();
  });
  it('offers two scenes in one room one after the other', () => {
    expect(nextScene(pub, away('A08', { act: 2, flags: ['EV1'], notebook: ['E11'] }))).toBe('S3');
    expect(nextScene(pub, away('A08', { act: 2, flags: ['EV1'], notebook: ['E11', 'S3'] }))).toBe('S4');
  });
  it('offers S2 in the library once E05 is found (core since stage 1.2)', () => {
    expect(nextScene(pub, away('A06', { notebook: ['E05'] }))).toBe('S2');
  });
  it('with Poirot in the room a private scene waits; S4, a staged quarrel, plays with him there (R4)', () => {
    expect(nextScene(pub, at('A06', { notebook: ['E05'] }))).toBeUndefined();
    expect(nextScene(pub, at('A08', { act: 3, flags: ['EV1'], notebook: ['E11', 'S3'] }))).toBe('S4');
  });
});

describe('room notices and act screens (decision 11)', () => {
  it("John's keys unlock Emily's bedroom: one room notice, then never again", () => {
    const s = at('A01', { act: 2 });
    expect(roomsOpened(pub, { state: { ...s, notebook: ['JC1'] }, added: ['JC1'] })).toEqual(['A02']);
    expect(roomsOpened(pub, { state: { ...s, notebook: ['JC1', 'E01'] }, added: ['E01'] })).toEqual([]);
    expect(roomsOpened(pub, { state: s, added: [] })).toEqual([]);
    expect(noticeText(pub, 'notice:room:A02')).toMatch(/Emily/);
  });

  it("a person's smells come from the notebook, in finding order (decision 9)", () => {
    const who = pub.characters.find((c) => c.sniff?.length)!;
    expect(smellsBy(pub, at('A01', {}), who.id)).toEqual([]);
    const s = at('A01', { notebook: [smellId(who.id, 0)] });
    expect(smellsBy(pub, s, who.id)).toEqual([who.sniff![0].text]);
    expect(smellsBy(pub, s, 'poirot')).toEqual([]);
    void apply;
  });
});
