import { describe, expect, it } from 'vitest';
import type { GameState } from '../src/shared/content.ts';
import { newGame } from '../src/shared/engine.ts';
import { loadContent } from '../src/shared/validate.ts';
import { BAND, listLayout, MAX_ROWS, rowKind, scrolled, shownRows } from '../src/client/talkList.ts';

const { pub } = loadContent();
const at = (notebook: string[]): GameState => ({ ...newGame(pub, 0), notebook });
const opts = { head: 30, gap: 11, side: 147, chest: 118 };

describe('talk topic list (5.6)', () => {
  it('a row is asked when all its lines are heard, new when a find opened it or it has an unheard line, else plain', () => {
    expect(rowKind(pub, at(['JC1']), ['JC1'])).toBe('asked');
    expect(rowKind(pub, at([]), ['JC2'])).toBe('plain');
    expect(rowKind(pub, at(['E13']), ['DO6'])).toBe('new'); // DO6 waits on E13 (1.1)
    expect(rowKind(pub, at(['JC1']), ['JC1', 'JC2'])).toBe('new');
  });

  it('at most three questions show at a time, fewer when they are too tall, and the list scrolls row by row', () => {
    expect(MAX_ROWS).toBe(3);
    expect(shownRows([60, 60, 60, 60, 60], 0, 1000)).toBe(3);
    expect(shownRows([60, 60, 60, 60, 60], 3, 1000)).toBe(2);
    expect(shownRows([300, 300, 300], 0, 500, 10)).toBe(1);
    expect(shownRows([900], 0, 500)).toBe(1); // never none
    expect(scrolled(0, 1, 5, 3)).toBe(1);
    expect(scrolled(2, 1, 5, 3)).toBe(2);
    expect(scrolled(0, -1, 5, 3)).toBe(0);
  });

  it('the list sits beside the person, away from Poirot, and inside the band', () => {
    const six = [62, 62, 96, 62, 62, 62];
    const right = listLayout({ x: 1300, y: 300 }, 500, 400, six, opts);
    expect(right.x).toBeGreaterThan(1300); // Poirot on the left: the list on the far side
    const left = listLayout({ x: 700, y: 300 }, 1200, 400, six, opts);
    expect(left.x + 400).toBeLessThan(700);
    const edge = listLayout({ x: 1700, y: 300 }, 1200, 400, six, opts);
    expect(edge.x + 400).toBeLessThanOrEqual(1920 - BAND.edge); // no room on the right: the other side
    expect(edge.x + 400).toBeLessThan(1200); // past Poirot, not over him
    expect(listLayout({ x: 640, y: 300 }, 830, 480, six, opts).x).toBeGreaterThan(830); // no room on the left: past Poirot on the right
    for (const l of [right, left, edge]) {
      expect(l.head).toBeGreaterThanOrEqual(BAND.top);
      l.rows.forEach((y, i) => { if (i) expect(y).toBeGreaterThanOrEqual(l.rows[i - 1] + six[i - 1]); }); // no overlap
      expect(l.rows[5] + six[5]).toBeLessThanOrEqual(BAND.bottom);
    }
    // Phone sizes: tall rows move up and close their gaps, never past the band.
    const tall = listLayout({ x: 1300, y: 300 }, 500, 900, Array(6).fill(122), { ...opts, head: 60, gap: 26 });
    expect(tall.head).toBeGreaterThanOrEqual(BAND.top);
    expect(tall.rows[5] + 122).toBeLessThanOrEqual(BAND.bottom);
  });
});

describe('talk list over the head (review fix M6)', () => {
  it('goes over the person when the far side has no room, centred on them, never past Poirot', () => {
    const three = [62, 62, 62];
    const l = listLayout({ x: 400, y: 420 }, 550, 460, three, opts); // Cynthia by the left wall, Poirot on her right
    expect(l.x).toBeLessThan(400);
    expect(l.x + 460).toBeGreaterThan(400);
    expect(l.rows[2] + 62).toBeLessThanOrEqual(420);
    expect(l.head).toBeGreaterThanOrEqual(BAND.top);
  });
});
