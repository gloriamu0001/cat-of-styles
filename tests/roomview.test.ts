// Step 5.4: the room fills the screen, trimmed at the edges, and its safe area (hotspots, painted doors' tags, people,
// stand cells) stays in view at 16:9, 19.5:9 and 4:3. Where keeping it in view leaves bands, the room needs its
// painting extended (an outpainting fix, priced first): the list below says which rooms, so a change shows.
import { describe, expect, it } from 'vitest';
import { canvasFor, roomToPage, roomView, safeArea, tagClear, tagSpot } from '../src/client/room/view.ts';
import { tagRows } from '../src/client/i18n.ts';
import { hintedItems } from '../src/client/room/hinted.ts';
import { pxPerCm, ROOMS } from '../src/client/rooms.ts';
import { STANDS } from '../src/client/stands.ts';
import { WALKS } from '../src/client/walk/index.ts';
import { inDoorway } from '../src/client/movement.ts';
import { newGame } from '../src/shared/engine.ts';
import { loadContent } from '../src/shared/validate.ts';

const SCREENS = { '16:9': [1920, 1080], '19.5:9': [844, 390], '4:3': [1024, 768] } as const;
const inside = (p: { x: number; y: number }, v: { x: number; y: number; w: number; h: number }) => p.x >= v.x - 1e-6 && p.x <= v.x + v.w + 1e-6 && p.y >= v.y - 1e-6 && p.y <= v.y + v.h + 1e-6;

describe('the room fills the screen', () => {
  it('the canvas always holds the whole page', () => {
    for (const [sw, sh] of Object.values(SCREENS)) {
      const c = canvasFor(sw, sh);
      expect(c.w).toBeGreaterThanOrEqual(1920);
      expect(c.h).toBeGreaterThanOrEqual(1080);
      expect(Math.abs(c.w / c.h - sw / sh)).toBeLessThan(0.01);
    }
  });

  for (const [name, [sw, sh]] of Object.entries(SCREENS)) {
    it(`at ${name} every hotspot, painted door tag, person and stand cell is on screen`, () => {
      const c = canvasFor(sw, sh);
      for (const area of Object.keys(ROOMS)) {
        const v = roomView(c.w, c.h, safeArea(area));
        expect(v.zoom, area).toBeGreaterThanOrEqual(Math.min(c.w / 1920, c.h / 1080) - 1e-9); // never smaller than the whole painting
        const pts = [
          ...ROOMS[area].hotspots.flatMap((h) => [{ x: h.x, y: h.y }, { x: h.x + h.w, y: h.y + h.h }]),
          ...WALKS[area].doors.filter((d) => inDoorway(WALKS[area], d)).map((d) => d.tag ?? { x: d.x + d.w / 2, y: d.y + d.h / 2 }),
          ...Object.values(STANDS[area] ?? {}).flatMap((p) => [p, { x: p.x, y: p.y - pxPerCm(p.y) * 170 }]),
          ...Object.values(WALKS[area].grid.items),
        ].map((p) => ({ x: Math.min(Math.max(p.x, 0), 1920), y: Math.min(Math.max(p.y, 0), 1080) })); // the painting's own edge is its limit
        for (const p of pts) expect(inside(p, v), `${area} ${name} (${p.x}, ${p.y})`).toBe(true);
      }
    });
  }

  it('16:9 shows each painting whole; the wider phone covers every room; 4:3 leaves bands where a room needs its painting extended', () => {
    const bands = (sw: number, sh: number) => {
      const c = canvasFor(sw, sh);
      return Object.keys(ROOMS).filter((a) => !roomView(c.w, c.h, safeArea(a)).covers);
    };
    for (const a of Object.keys(ROOMS)) expect(roomView(1920, 1080, safeArea(a))).toMatchObject({ x: 0, y: 0, zoom: 1, covers: true });
    expect(bands(844, 390)).toEqual([]);
    expect(bands(1440, 900)).toEqual(['A08', 'A10']); // 16:10, most laptops: thin bands in the garden and the Cavendish rooms
    expect(bands(1024, 768)).toEqual(['A01', 'A02', 'A03', 'A07', 'A08', 'A09', 'A10']);
  });

  it('a room point maps onto the page the room camera shows it at', () => {
    const c = canvasFor(844, 390), v = roomView(c.w, c.h, safeArea('A02'));
    const mid = roomToPage(v, c.w, c.h, { x: v.x + v.w / 2, y: v.y + v.h / 2 });
    expect(mid.x).toBeCloseTo(960);
    expect(mid.y).toBeCloseTo(540);
  });
});

describe('figures and doors', () => {
  it('a person is shorter than every painted door at its foot (figures and doors share one scale)', () => {
    for (const [area, room] of Object.entries(WALKS)) {
      for (const d of room.doors.filter((x) => inDoorway(room, x) && x.y + x.h > 600)) { // ground-floor doorways, not stair flights
        const cm = d.h / pxPerCm(d.y + d.h);
        expect(cm, `${area} to ${d.to}`).toBeGreaterThan(190);
        expect(cm, `${area} to ${d.to}`).toBeLessThan(400);
      }
    }
  });
});

describe("Poirot's hint target", () => {
  it('after a firm hint the item it waits for glows until found', () => {
    const { pub } = loadContent();
    const s = newGame(pub, 0);
    expect(hintedItems(pub, s)).toEqual([]);
    const heard = { ...s, notebook: ['JC1'], hintsUsed: ['bottle:soft', 'bottle:firm'] }; // the bottle hint waits for the keys (S3)
    expect(hintedItems(pub, heard)).toContain('E14');
    expect(hintedItems(pub, { ...heard, notebook: [...heard.notebook, 'E14'] })).not.toContain('E14');
  });

  it('a door tag sits inside the part of its door in view, or not at all (stage 5b, boards 05 and 10)', () => {
    const door = { x: 100, y: 300, w: 120, h: 300 }, all = { x: 0, y: 0, w: 1920, h: 1080 };
    expect(tagSpot(door, all, 100, 80, { x: 160, y: 450 })).toEqual({ x: 160, y: 450 });
    expect(tagSpot(door, all, 100, 80, { x: 0, y: 900 })).toEqual({ x: 150, y: 560 }); // pulled inside the door
    expect(tagSpot(door, all, 130, 80, { x: 160, y: 450 })).toBeUndefined(); // wider than the door
    expect(tagSpot(door, { x: 200, y: 0, w: 1720, h: 1080 }, 100, 80, { x: 160, y: 450 })).toBeUndefined(); // the door is cut off
    expect(tagSpot(door, { x: 0, y: 0, w: 1920, h: 500 }, 100, 80, { x: 160, y: 450 })).toEqual({ x: 160, y: 450 }); // its top half shows
  });

  it('a door tag moves along, above or beside its doorway off what it would cover (stage 5c A4, stage 5d)', () => {
    const door = { x: 100, y: 300, w: 120, h: 300 }, all = { x: 0, y: 0, w: 1920, h: 1080 }, at = { x: 160, y: 450 };
    const poirot = { x: 110, y: 380, w: 100, h: 220 }, tall = { x: 110, y: 300, w: 100, h: 300 };
    expect(tagClear(door, all, 100, 40, at, [])).toEqual(at); // no one there: it stays
    expect(tagClear(door, all, 100, 40, at, [poirot])).toEqual({ x: 160, y: 350 }); // up the doorway, over his head
    expect(tagClear(door, all, 100, 40, at, [tall])).toEqual({ x: 160, y: 272 }); // the doorway full: above it
    expect(tagClear(door, { x: 0, y: 290, w: 1920, h: 790 }, 100, 40, at, [tall])).toEqual({ x: 278, y: 450 }); // no room above, none left: right
    expect(tagClear(door, { x: 0, y: 290, w: 1920, h: 790 }, 100, 40, at, [tall, { x: 230, y: 0, w: 2000, h: 1080 }, { x: 0, y: 0, w: 100, h: 1080 }])).toEqual({ x: 160, y: 628 }); // only below is left
  });

  it('a two-row door tag breaks where its wider row is narrowest (stage 5d)', () => {
    const w = (s: string) => s.length * 10;
    expect(tagRows('Library', w, 50)).toBe('Library'); // one word: one row, however wide
    expect(tagRows("Emily's room", w, 200)).toBe("Emily's room"); // it fits
    expect(tagRows('Kamers van de Cavendishes', w, 100)).toBe('Kamers van de\nCavendishes');
    expect(tagRows('Drawing-room', w, 100)).toBe('Drawing-\nroom');
    expect(tagRows('Emily 的卧室', w, 50)).toBe('Emily\n的卧室'); // never inside a Latin name
    expect(tagRows('小起居室', w, 30)).toBe('小起居室'); // no row of one or two characters
    expect(tagRows('Cavendish 家', w, 50)).toBe('Cavendish 家');
    expect(tagRows('Cynthia 的房间', w, 50)).toBe('Cynthia\n的房间');
  });
});
