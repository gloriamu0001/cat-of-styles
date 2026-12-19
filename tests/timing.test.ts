import { describe, expect, it } from 'vitest';
import type * as Phaser from 'phaser';
import type { CatSprite } from '../src/client/cat/Sprite.ts';
import { current, MAX_STEP_MS, same, WALK_SPEED, type Point } from '../src/client/movement.ts';
import { WALKS } from '../src/client/walk/index.ts';
import { Walker } from '../src/client/walk/Walker.ts';

// A walker on a stand-in scene: `loop.rawDelta` is the real time since the last frame, as Phaser's TimeStep sets it.
const setup = (area: string) => {
  const loop = { rawDelta: 0 };
  const scene = { game: { loop } } as unknown as Phaser.Scene;
  const figure = { container: { setPosition() {} }, facing: 1, drive: {}, stride() {} } as unknown as CatSprite;
  const g = WALKS[area].grid;
  const w = new Walker(scene, figure, { ...g.start, facing: 1 });
  // A long walk toward the back and across: at every depth the same screen speed (2B.1).
  const right: Point[] = [{ x: g.start.x + 200, y: g.start.y - 150 }, { x: g.start.x + 1400, y: g.start.y - 150 }];
  void w.walkTo(right);
  /** Runs frames of `real` ms each; Phaser reports `reported` as the delta. */
  const frames = (n: number, real: number, reported: number) => {
    for (let i = 0; i < n; i++) { loop.rawDelta = real; w.update(reported, true); }
  };
  return { w, frames, x0: w.cat.x };
};

describe('walk timing', () => {
  it('walks WALK_SPEED px per real second in every room, whatever delta Phaser reports', () => {
    expect(Object.keys(WALKS)).toEqual(['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08', 'A09', 'A10']);
    for (const area of Object.keys(WALKS)) {
      for (const [fps, reported] of [[50, 1000 / 60], [60, 1000 / 60], [120, 1000 / 120], [30, 1000 / 60], [50, 8]]) {
        const { w, frames, x0 } = setup(area);
        frames(fps, 1000 / fps, reported); // one real second; 16.67 is Phaser's cap after a start or refocus
        const walked = Math.hypot(200, 150) + (w.cat.x - x0 - 200); // the first leg, then along the second
        expect(walked, `${area} at ${fps} fps, Phaser delta ${reported.toFixed(2)} ms`).toBeCloseTo(WALK_SPEED, 6);
      }
    }
  });

  it('a long gap (a tab switch) walks at most MAX_STEP_MS: the cat never teleports', () => {
    const { w, frames, x0 } = setup('A02');
    frames(1, 5000, 1000 / 60);
    expect(Math.hypot(w.cat.x - x0, w.cat.y - WALKS.A02.grid.start.y)).toBeCloseTo((WALK_SPEED * MAX_STEP_MS) / 1000, 6);
  });

  it('skip() still lands the cat on its target at once', async () => {
    const { w, frames } = setup('A07');
    const end = { x: 1700, y: 900 };
    const arrived = w.walkTo([{ x: 900, y: 700 }, end]);
    w.skip();
    frames(1, 1000 / 60, 1000 / 60);
    expect(await arrived).toBe(true);
    expect(w.cat).toMatchObject(end);
  });

  it('after skip() every later walk and jump of the click lands at once, a jump in flight too (2.3)', async () => {
    const { w } = setup('A07');
    let flying: { onComplete: () => void } | undefined;
    (w as any).scene.tweens = { addCounter: (cfg: { onComplete: () => void }) => { flying = cfg; return { complete: () => cfg.onComplete() }; } };
    const to = { ...w.cat, x: w.cat.x + 50, y: w.cat.y - 200 };
    const inAir = w.jump({ from: w.cat, to, facing: 1 } as any);
    expect(flying).toBeDefined();
    w.skip(); // the jump under way lands now
    await inAir;
    expect(w.cat).toMatchObject({ x: to.x, y: to.y });
    flying = undefined;
    const again = { ...to, x: to.x + 30 };
    await w.jump({ from: to, to: again, facing: 1 } as any); // a later jump of the same click: no arc at all
    expect(flying).toBeUndefined();
    expect(w.cat).toMatchObject({ x: again.x, y: again.y });
    void w.walkTo([{ x: again.x + 40, y: again.y }]);
    expect(w.cat.x).toBe(again.x + 40); // a later walk: there at once
    w.hurry = false; // a new click walks again
    void w.walkTo([{ x: again.x, y: again.y }]);
    expect(w.cat.x).toBe(again.x + 40);
  });
});

describe('click targets across a refresh (2.8)', () => {
  it('match by key, and the target of the same key as drawn now runs on arrival', () => {
    const old = { key: 'E05', uses: 1 }, now = { key: 'E05', uses: 2 }, floor = {};
    expect(same(old, now)).toBe(true);
    expect(same({}, {})).toBe(false); // floor clicks never match
    expect(same(floor, floor)).toBe(true);
    expect(current(old, [{ key: 'E07', uses: 1 }, now])).toBe(now);
    expect(current(old, [])).toBeUndefined(); // no longer offered: nothing runs
    expect(current(floor, [])).toBe(floor);
  });
});
