import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({})); // Window.ts loads Phaser; its WINDOW box needs none of it
import { HUD_BAR } from '../src/client/panels/layout.ts';
import { floorOf, heard, MAP_AREA, MAP_SCALE, PLAN, planClick, roomAt, toScreen, toSheet, WINDOW, type Pt } from '../src/client/plan.ts';
import { MIN } from '../src/client/ui/styles.ts';
import { WINDOW as SHARED_WINDOW } from '../src/client/ui/Window.ts';
import { newGame } from '../src/shared/engine.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();
const s = { ...newGame(pub, 0), area: 'A10', poirot: 'A10' }; // act 1, the cat in A10 (a new game starts in A09 now)
const named = PLAN.rooms.filter((r) => r.label);

describe('floor plan', () => {
  it('every area has a named room, and a click at its name gives that area on its floor', () => {
    for (const a of pub.areas) expect(named.some((r) => r.area === a.id), a.id).toBe(true);
    for (const r of named) expect(roomAt(r.floor, ...r.label!), `${r.area} ${r.floor}`).toBe(r.area);
  });

  it("Alfred's room is part of A02; Lawrence's room and the other rooms of the house are not areas", () => {
    expect(roomAt('first', 2676, 586)).toBe('A02'); // Alfred's room, at its label point in map-rooms.json
    expect(roomAt('first', 1353, 667)).toBeUndefined(); // Lawrence's room
    expect(roomAt('first', 3054, 586)).toBeUndefined(); // the bathroom
    expect(roomAt('first', 1677, 564)).toBeUndefined(); // the dressing-room, in the notch of A10
    expect(roomAt('first', 1614, 325)).toBeUndefined(); // the servants' passage, above A09
    expect(roomAt('ground', 1569, 1758)).toBeUndefined(); // the dining-room: inside the house, so not the garden
    expect(roomAt('ground', 2811, 1515)).toBeUndefined(); // the cloakroom
    expect(roomAt('ground', 2676, 586)).toBeUndefined(); // the upper floor's rooms are not on the ground floor
  });

  it('the garden is the lawn above and below the house', () => {
    expect(roomAt('ground', 1000, 1000)).toBe('A08');
    expect(roomAt('ground', 900, 1840)).toBe('A08'); // below the kitchen, which stops short of the dining-room's wall
    expect(roomAt('ground', 2190, 2000)).toBe('A08');
    expect(roomAt('ground', 2190, 1860)).toBe('A01'); // the hall's own wall: the house comes first
  });

  it('each room is at least a touch target on screen, and lies inside the map area', () => {
    for (const r of [...PLAN.rooms, ...PLAN.shut]) {
      const pts = r.points.map(toScreen);
      const xs = pts.map((p) => Math.min(Math.max(p[0], MAP_AREA.x), MAP_AREA.x + MAP_AREA.w));
      const ys = pts.map((p) => Math.min(Math.max(p[1], MAP_AREA.y), MAP_AREA.y + MAP_AREA.h));
      const what = `${r.area} ${r.floor}`;
      if (r.area !== 'lawrence') {
        expect(Math.max(...xs) - Math.min(...xs), what).toBeGreaterThanOrEqual(MIN.touch);
        expect(Math.max(...ys) - Math.min(...ys), what).toBeGreaterThanOrEqual(MIN.touch);
      }
      if (r.area !== 'A08') for (const [x, y] of pts) { // the garden runs to the view's edge
        expect(x, what).toBeGreaterThanOrEqual(MAP_AREA.x);
        expect(x, what).toBeLessThanOrEqual(MAP_AREA.x + MAP_AREA.w);
        expect(y, what).toBeGreaterThanOrEqual(MAP_AREA.y);
        expect(y, what).toBeLessThanOrEqual(MAP_AREA.y + MAP_AREA.h);
      }
    }
  });

  it("the map fills the window's paper below the menu bar, and screen and sheet points map both ways", () => {
    const over = (a: typeof MAP_AREA, b: typeof MAP_AREA) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    expect(WINDOW).toEqual(SHARED_WINDOW);
    expect(over(MAP_AREA, HUD_BAR)).toBe(false);
    expect(MAP_AREA.x).toBeGreaterThan(WINDOW.x);
    expect(MAP_AREA.x + MAP_AREA.w).toBeLessThan(WINDOW.x + WINDOW.w);
    expect(MAP_AREA.y + MAP_AREA.h).toBeLessThan(WINDOW.y + WINDOW.h);
    expect(MAP_AREA.h / MAP_SCALE).toBeGreaterThan(2060); // the garden's lowest point shows
    const p: Pt = [2190, 1515];
    expect(toSheet(toScreen(p)).map(Math.round)).toEqual(p);
  });

  it('the outlines are those of map-rooms.json to the pixel (the garden excepted: it fills the view)', () => {
    type R = { floor: string; points: number[][]; engine_area?: string };
    const json = JSON.parse(readFileSync('docs/art/map-rooms.json', 'utf8')) as { areas: Record<string, R[]>; other_rooms: Record<string, R[]> };
    const key = (floor: string, pts: readonly (readonly number[])[]) => `${floor} ${pts.map((p) => p.map(Math.round).join(',')).sort().join(' ')}`;
    const want = [...Object.entries(json.areas).filter(([a]) => a !== 'A08').flatMap(([a, rs]) => rs.map((r) => `${r.engine_area ?? a} ${key(r.floor, r.points)}`)),
      ...json.other_rooms["Lawrence's room"].map((r) => `lawrence ${key(r.floor, r.points)}`)];
    const have = [...PLAN.rooms, ...PLAN.shut].filter((r) => r.area !== 'A08').map((r) => `${r.area} ${key(r.floor, r.points)}`);
    expect(have.sort()).toEqual(want.sort());
  });

  it('the map opens on the floor of the cat', () => {
    expect(floorOf('A10')).toBe('first');
    expect(floorOf('A02')).toBe('first');
    expect(floorOf('A01')).toBe('ground'); // the hall
    expect(floorOf('A08')).toBe('ground');
  });

  it('a click travels through open rooms only', () => {
    expect(planClick(pub, s, 2676, 289)).toEqual({ closed: 'A02' }); // Emily's room opens with John's keys (gate 1)
    const keys = { ...s, notebook: ['JC1'] };
    expect(planClick(pub, keys, 2676, 289)).toEqual({ travel: ['A09', 'A01', 'A02'] }); // then: three trips, one click
    expect(planClick(pub, keys, 2676, 586)).toEqual({ travel: ['A09', 'A01', 'A02'] }); // Alfred's room is A02
    expect(planClick(pub, s, 1636, 1353)).toEqual({ closed: 'A04' }); // the boudoir opens with act 2
    expect(planClick(pub, s, 1677, 672)).toEqual({ here: true });
    expect(planClick(pub, s, 2190, 451)).toEqual({ travel: ['A09', 'A01'] }); // the gallery, on the upper floor, is A01 too
    expect(planClick(pub, s, 1353, 667)).toBeUndefined(); // Lawrence's room
    expect(planClick(pub, s, 20, 20)).toBeUndefined();
  });

  it("the bolt sits in the wall between Emily's room and Cynthia's", () => {
    const [x, y] = PLAN.bolt.at;
    expect(roomAt('first', x - 5, y)).toBe('A02');
    expect(roomAt('first', x + 5, y)).toBe('A03');
  });

  it('the cat hears a ready scene next door as a notice, worded as a sound, never its own room nor where Poirot waits (decision 11)', () => {
    expect(heard(pub, s)).toEqual([]);
    const act2 = { ...s, act: 2, notebook: ['JC1'], area: 'A01', poirot: 'A01' };
    expect(heard(pub, act2)).toEqual(['notice:scene:S1']); // the passage is next to the hall
    expect(heard(pub, { ...act2, area: 'A09', poirot: 'A09' })).toEqual([]); // in the passage itself: it plays there instead
    expect(heard(pub, { ...act2, area: 'A10', poirot: 'A10' })).toEqual(['notice:scene:S1']); // A10 opens on the passage
    expect(heard(pub, { ...act2, area: 'A07', poirot: 'A07' })).toEqual(['notice:scene:S1']);
    expect(heard(pub, { ...act2, area: 'A06', poirot: 'A06' })).toEqual([]); // the library is not next to the passage
    expect(heard(pub, { ...act2, notebook: ['JC1', 'S1'] })).toEqual([]); // heard
    expect(heard(pub, { ...act2, poirot: 'A09' })).toEqual([]); // Poirot stands there: the private scene waits (R4)
    const ev1 = { ...s, act: 3, area: 'A01', poirot: 'A08', flags: [...s.flags, 'EV1'] };
    expect(heard(pub, ev1)).toEqual(['notice:scene:S4', 'notice:scene:S5']); // S4 plays with Poirot there (gate 11)
    for (const k of heard(pub, ev1)) expect(pub.cues[k]?.[0].text, k).toMatch(/garden|kitchen/);
  });

  it("EV2's creak: overhead downstairs, along the passage upstairs, first in the queue; none in Emily's bedroom", () => {
    const ev2 = { ...s, act: 4, notebook: ['JC1', 'S1', 'S2', 'S3', 'S4', 'S5'], flags: [...s.flags, 'EV2'] };
    expect(heard(pub, { ...ev2, area: 'A01' })[0]).toBe('notice:ev2:down');
    expect(heard(pub, { ...ev2, area: 'A10' })[0]).toBe('notice:ev2:up');
    expect(heard(pub, { ...ev2, area: 'A02' })).not.toContain('notice:ev2:up');
    expect(heard(pub, { ...ev2, area: 'A01', notebook: [...ev2.notebook, 'PO4'] })).toEqual([]); // answered
  });
});
