// The walking cat on a room picture: it walks a path over the walk grid and jumps onto furniture (spec "Walking").
// It drives the cat: where it is, which way it faces, its size for the depth, whether it is in the air.
import type * as Phaser from 'phaser';
import type { CatSprite } from '../cat/Sprite.ts';
import { headingOf } from '../cat/sheet.ts';
import { arc, drawDepth, JUMP_MS, MAX_STEP_MS, scaleAt, walkAlong, type Cat, type Jump, type Point } from '../movement.ts';

const CROUCH_MS = 120; // the cat crouches this long before it leaves the ground

export class Walker {
  cat: Cat;
  private air?: number; // the jump's pose progress: 0 while it crouches, then 0.15 to 1 in flight (the pose's crouch ends at 0.15)
  private target?: { path: Point[]; done: (arrived: boolean) => void };
  private flight?: Phaser.Tweens.Tween;
  /** Set by skip(), cleared by the room on a new click: every walk and jump until then lands at once. */
  hurry = false;
  private scene: Phaser.Scene;
  private figure: CatSprite;

  /** `figure` is the cat, already sized for the floor line; its origin is its ground centre. */
  constructor(scene: Phaser.Scene, figure: CatSprite, start: Cat) {
    this.scene = scene;
    this.figure = figure;
    this.cat = start;
    this.draw();
  }

  /** On a furniture top the cat keeps the size and draw order of the floor it jumped from. */
  private draw(at: Point = this.cat, floorY = this.cat.from?.y ?? this.cat.y) {
    this.figure.container.setPosition(at.x, at.y);
    this.figure.container.setDepth?.(drawDepth(floorY));
    this.figure.facing = this.cat.facing;
    this.figure.scale = scaleAt(floorY);
  }

  /** Walks `path` (its turning points): true on arrival, false when `stop()` (or a new walk) ends it. */
  walkTo(path: Point[]): Promise<boolean> {
    this.stop();
    return new Promise((done) => {
      this.target = { path: [...path], done };
      if (this.hurry) this.skip();
    });
  }

  /** Ends a walk where the cat is. A jump in flight still lands. */
  stop() {
    const t = this.target;
    this.target = undefined;
    t?.done(false);
  }

  /**
   * A second click on the same target: the walk under way arrives at once (its promise resolves true on the next frame), a
   * jump in flight lands now, and so does every later walk and jump of this click (`hurry`).
   */
  skip() {
    this.hurry = true;
    const end = this.target?.path.at(-1);
    if (end && this.target) { this.cat = { ...this.cat, x: end.x, y: end.y }; this.target.path = []; }
    this.flight?.complete();
  }

  /** The jump: a crouch, then the arc; resolves on landing, exactly at the jump's target. */
  jump(j: Jump): Promise<void> {
    const land = (): Cat => ({ x: j.to.x, y: j.to.y, facing: j.facing, ...(j.onto ? { from: j.from } : {}) });
    if (this.hurry) {
      this.cat = land();
      this.draw();
      return Promise.resolve();
    }
    this.air = 0;
    this.cat = { ...this.cat, facing: j.facing };
    this.figure.facing = j.facing;
    const floorY = j.onto ? j.from.y : j.to.y;
    return new Promise((done) => {
      this.flight = this.scene.tweens.addCounter({
        from: 0, to: 1, duration: JUMP_MS, delay: CROUCH_MS, ease: 'Sine.easeInOut',
        onUpdate: (tw) => {
          const v = tw.getValue() ?? 1;
          this.air = 0.15 + 0.85 * v;
          this.draw(arc(j, v), floorY);
        },
        onComplete: () => { this.flight = undefined; this.cat = land(); this.air = undefined; this.draw(); done(); },
      });
    });
  }

  /**
   * One frame. With `free` false (a card or a prompt is up) the cat stays where it is. The walk ignores Phaser's `delta`:
   * Phaser caps it at 16.67 ms for 120 frames after the start or a refocus, and while unfocused, which slowed the cat
   * (stage 0). It walks the real time since the last frame (game.loop.rawDelta) instead, at most MAX_STEP_MS.
   */
  update(_delta: number, free: boolean) {
    if (this.air !== undefined) {
      this.figure.drive = { moving: false, low: false, air: this.air };
      return;
    }
    if (!free || !this.target) { // still: no redraw, so Room.use can turn the cat toward the item
      this.figure.drive = { moving: false, low: false };
      return;
    }
    const was = this.cat;
    const step = walkAlong(this.cat, this.target.path, Math.min(this.scene.game.loop.rawDelta, MAX_STEP_MS));
    this.cat = step.cat;
    this.target.path = step.path;
    const moved = Math.hypot(this.cat.x - was.x, this.cat.y - was.y);
    this.figure.stride(moved / scaleAt(this.cat.y)); // a smaller cat takes more steps for the same screen distance
    if (moved > 0) this.figure.heading = headingOf(this.cat.x - was.x, this.cat.y - was.y);
    this.figure.drive = { moving: moved > 0, low: false };
    this.draw();
    if (!step.path.length) {
      const t = this.target;
      this.target = undefined;
      t.done(true);
    }
  }
}
