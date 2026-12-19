import { describe, expect, it } from 'vitest';
import { inDoorway, pick, runner, type Step } from '../src/client/movement.ts';
import { cellOf, open } from '../src/shared/walkgrid.ts';
import { ROOMS, type Box } from '../src/client/rooms.ts';
import { MIN } from '../src/client/ui/styles.ts';
import { WALKS } from '../src/client/walk/index.ts';
import { loadContent } from '../src/shared/validate.ts';

const walkTo = (x: number, y = 900): Step => ({ kind: 'walk', path: [{ x, y }] });

describe('runner', () => {
  // Each step waits until the test lets it end; `stop` ends the step in progress, as Walker.stop ends a walk.
  const setup = () => {
    let end: (() => void) | undefined;
    const done: string[] = [];
    const go = runner<{ id: string; then: () => Promise<void> }>(
      () => [walkTo(500), walkTo(600)],
      () => new Promise<void>((r) => { end = r; }),
      () => end?.(),
    );
    const target = (id: string) => ({ id, then: async () => { done.push(id); } });
    const step = async () => { end?.(); await new Promise((r) => setTimeout(r)); };
    return { go, target, step, done };
  };
  it('two quick clicks on one item open one card', async () => {
    const { go, target, step, done } = setup();
    const a = target('a');
    go(a);
    go(a);
    for (let i = 0; i < 4; i++) await step();
    expect(done).toEqual(['a']);
  });
  it('a click mid-walk replaces the target; the first never arrives', async () => {
    const { go, target, step, done } = setup();
    go(target('a'));
    await step();
    go(target('b'));
    for (let i = 0; i < 4; i++) await step();
    expect(done).toEqual(['b']);
  });
});

describe('pick', () => {
  const boxes = [{ id: 'a', x: 100, y: 100, w: 40, h: 40 }, { id: 'b', x: 300, y: 100, w: 200, h: 200 }, { id: 'c', x: 320, y: 120, w: 50, h: 50 }];
  it('a tap inside a box picks it; inside two, the smaller', () => {
    expect(pick(boxes, { x: 120, y: 120 }, 60)?.id).toBe('a');
    expect(pick(boxes, { x: 340, y: 140 }, 60)?.id).toBe('c');
    expect(pick(boxes, { x: 450, y: 250 }, 60)?.id).toBe('b');
  });
  it('a tap near a box picks it within reach; the nearer of two wins', () => {
    expect(pick(boxes, { x: 195, y: 120 }, 60)?.id).toBe('a'); // 55 px right of a
    expect(pick(boxes, { x: 205, y: 120 }, 60)).toBeUndefined(); // 65 px from a, 95 from b
    expect(pick(boxes, { x: 250, y: 120 }, 60)?.id).toBe('b'); // 110 from a, 50 from b
  });
});

describe('jumps and doors data', () => {
  const { pub } = loadContent();
  const core = pub.evidence.filter((e) => e.tier === 'core');
  const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it("every jump item's grid anchor lands over its box", () => {
    for (const [area, room] of Object.entries(WALKS)) for (const [id, a] of Object.entries(room.grid.items)) {
      if (a.action !== 'jump') continue;
      const h = ROOMS[area].hotspots.find((x) => x.item === id)!;
      expect(a.to!.x >= h.x - 60 && a.to!.x <= h.x + h.w + 60, id).toBe(true);
    }
  });
  it.each(Object.entries(WALKS))('%s: on the walkable floor a click picks a door only at its doorway\'s foot, never an edge exit (only its tag)', (_id, room) => {
    const picked = room.doors.filter((d) => inDoorway(room, d)); // what the room's hit tries (room/cat.ts)
    const rows = room.grid.rows;
    for (let y = 0; y < 1080; y += 5) for (let x = 0; x < 1920; x += 5) {
      const c = cellOf(rows, { x, y });
      const d = c && open(rows, c) ? pick(picked, { x, y }, 0) : undefined;
      // The floor runs a little way into some doorways (up to 75 px, John's door in A09); in front of a door it never picks.
      if (d) expect(d.y + d.h - y, `floor ${x},${y} picks ${d.key ?? d.to}`).toBeLessThanOrEqual(80);
    }
    for (const d of room.doors) {
      if (inDoorway(room, d)) expect(pick(picked, { x: d.x + d.w / 2, y: d.y + d.h / 2 }, 0), `${d.to} in the doorway`).toBe(d);
      expect(Math.min(d.w, d.h), `${d.to} size`).toBeGreaterThanOrEqual(MIN.touch);
    }
  });
  it.each(Object.entries(WALKS))('%s: every door leads to a connected area and covers no core hotspot', (id, room) => {
    const area = pub.areas.find((a) => a.id === id)!;
    for (const d of room.doors) {
      expect(area.connects).toContain(d.to);
      for (const h of ROOMS[id].hotspots.filter((x) => core.some((e) => e.id === x.item))) expect(overlap(d, h), `${d.to} ${h.item}`).toBe(false);
    }
  });
});
