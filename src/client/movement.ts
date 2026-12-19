// Pure movement rules for the cat. No Phaser here: the walker and the room's click handler drive these.
// The cat walks the room's walk grid (content/public/walkgrid/A0N.json, docs/spec/walkgrid.md): A* between cells, drawn
// smaller toward the back.
import type { Box } from './rooms.ts';
import { depthAt, findPath, nearestOpen, type Action, type Row, type WalkGrid } from '../shared/walkgrid.ts';

export interface Point { x: number; y: number }
/** `from`: set while the cat stands on a furniture top, the floor point it jumped from (and jumps back down to). */
export interface Cat extends Point { facing: 1 | -1; from?: Point }
/**
 * A way out to area `to`. The box (top-left x, y, width, height) is the doorway itself, never the floor in front of it; for
 * an exit with no painted door (its grid anchor has `edge`), the place at the room's edge where its tag stands. `key`: its
 * anchor in the grid's `doors` when not `to`. `tag`: the tag's centre when not the box's centre.
 */
export interface Door { to: string; key?: string; x: number; y: number; w: number; h: number; tag?: Point }
export interface Room { grid: WalkGrid; doors: Door[] }
/** onto: the jump lands on furniture (the cat keeps `from` to jump back down). */
export interface Jump { from: Point; to: Point; facing: 1 | -1; onto?: boolean }
/** One step of the cat's way to a clicked target. A walk follows `path`, its turning points. */
export type Step = { kind: 'walk'; path: Point[] } | { kind: 'jump'; jump: Jump } | { kind: 'crawl' | 'sniff' | 'paw'; at: Point };
/** Where a click sends the cat: the floor point it stands on, and what it does there (a jump lands on `to`). */
export interface Goal extends Point { action?: Action; to?: Point }

/**
 * Screen pixels per second, the same at every depth and in every room (2B.1): an unhurried cat, about five seconds across a
 * 1920-wide room (realignment 1). The cat shrinks toward the back but does not slow down.
 */
export const WALK_SPEED = 375;
/** The longest step one frame may walk: after a tab switch the cat walks on, it never teleports. */
export const MAX_STEP_MS = 100;
export const JUMP_MS = 650;

/** The cat's drawn size with its feet at y, as a share of its size at the floor line (y 880): the camera's depth, at least 0.3. */
export const scaleAt = (y: number): number => Math.max(0.3, depthAt(y));
/** Phaser depth for a figure whose feet are at y: lower on screen draws in front. Between the glows (0.5) and the "…" (0.85). */
export const drawDepth = (y: number): number => 0.6 + Math.min(Math.max(y, 0), 1200) / 10000;

const faceTo = (from: Point, to: Point, was: 1 | -1): 1 | -1 => (to.x > from.x + 0.5 ? 1 : to.x < from.x - 0.5 ? -1 : was);

/** Walks along `path` for `ms` at WALK_SPEED: where the cat gets to and the rest of the path. It faces the way it goes. */
export function walkAlong(cat: Cat, path: Point[], ms: number): { cat: Cat; path: Point[] } {
  let left = (WALK_SPEED * ms) / 1000;
  let c = cat;
  const rest = [...path];
  while (rest.length && left > 0) {
    const p = rest[0];
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    const facing = faceTo(c, p, c.facing);
    if (d <= left) { c = { x: p.x, y: p.y, facing }; rest.shift(); left -= d; }
    else { c = { x: c.x + ((p.x - c.x) * left) / d, y: c.y + ((p.y - c.y) * left) / d, facing }; left = 0; }
  }
  return { cat: c, path: rest };
}

/** Position along the jump at t in [0, 1]. At t = 1 it is exactly the jump's target, so the jump cannot miss. */
export function arc(j: Jump, t: number): Point {
  // Its top clears the higher end by 80 px.
  const lift = (Math.abs(j.to.y - j.from.y) / 2 + 80) * 4 * t * (1 - t);
  return { x: j.from.x * (1 - t) + j.to.x * t, y: j.from.y * (1 - t) + j.to.y * t - lift };
}

/**
 * The steps that take the cat from where it is to `goal` (spec "Walking"): down from a furniture top first, then a path over
 * the grid to the nearest walkable point of the goal, then its action there. A cat already on the goal's furniture top
 * needs none. No way there (an island of cells): the cat acts where it stands.
 */
export function planWalk(room: Room, from: Cat, goal: Goal): Step[] {
  const rows = room.grid.rows;
  if (from.from && goal.to && goal.to.x === from.x && goal.to.y === from.y) return [];
  const steps: Step[] = [];
  let here: Point = { x: from.x, y: from.y };
  let facing = from.facing;
  if (from.from) {
    facing = faceTo(here, from.from, facing);
    steps.push({ kind: 'jump', jump: { from: here, to: from.from, facing } });
    here = from.from;
  }
  const start = nearestOpen(rows, here) ?? here; // a cat set down beside the cells steps onto the nearest one
  const stand = nearestOpen(rows, goal) ?? goal;
  const way = findPath(rows, start, stand, room.grid.obstacles);
  const path = [...(start === here ? [] : [start]), ...(way ?? [])];
  if (path.length) {
    steps.push({ kind: 'walk', path });
    for (const p of path) { facing = faceTo(here, p, facing); here = p; }
  }
  if (goal.action === 'jump' && goal.to) steps.push({ kind: 'jump', jump: { from: here, to: goal.to, facing: faceTo(here, goal.to, facing), onto: true } });
  else if (goal.action === 'crawl' || goal.action === 'sniff' || goal.action === 'paw') steps.push({ kind: goal.action, at: here });
  return steps;
}

/**
 * Where the cat stands for a talk (Gloria, 2026-12-17: the cat walks over too, beside Poirot): on Poirot's far side from
 * the speaker once he has stepped beside them (room/people.ts poirotBeside); without Poirot, beside the speaker on the
 * cat's side. A little in front of their feet, so the cat does not hide behind them.
 */
export function besideSpot(speaker: Box, poirot: Box | undefined, catX: number): Point {
  const cx = speaker.x + speaker.w / 2;
  const y = speaker.y + speaker.h + 20;
  if (!poirot) { const side = catX >= cx ? 1 : -1; return { x: cx + side * (speaker.w / 2 + 60), y }; }
  const side = poirot.x + poirot.w / 2 >= cx ? 1 : -1;
  const px = Math.min(1820, Math.max(100, cx + side * (speaker.w / 2 + poirot.w / 2 + 10))); // as poirotBeside
  return { x: px + side * (poirot.w / 2 + 60), y };
}

/** Where the cat stands when Poirot himself is clicked: the free floor cell nearest the spot beside him, on the cat's side. */
export function poirotSpot(rows: Row[], poirot: Box, catX: number): Point {
  const s = besideSpot(poirot, undefined, catX);
  return nearestOpen(rows, s) ?? s;
}

/** The door's anchor in the grid: the floor point in front of it. */
export const anchorOf = (room: Room, d: Door) => room.grid.doors[d.key ?? d.to];

/** True for a painted door, whose box is its doorway; false for an edge exit, whose box is floor at the room's edge. */
export const inDoorway = (room: Room, d: Door): boolean => !anchorOf(room, d).edge;

/** The point the cat walks into on leaving by `d`, and comes out of on arriving: the doorway's foot, or past the room's edge. */
export function threshold(room: Room, d: Door): Point {
  const a = anchorOf(room, d);
  if (a.edge === 'left') return { x: -120, y: a.y };
  if (a.edge === 'right') return { x: 2040, y: a.y };
  if (a.edge === 'front') return { x: a.x, y: 1200 };
  return { x: d.x + d.w / 2, y: d.y + d.h };
}

/** The box nearest `p` (0 inside it) within `reach`; inside two boxes, the smaller. A finger-sized pick for small items. */
export function pick<T extends Box>(boxes: T[], p: Point, reach: number): T | undefined {
  const d = (b: Box) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h));
  let best: T | undefined;
  for (const b of boxes) {
    if (d(b) > reach) continue;
    if (!best || d(b) < d(best) || (d(b) === d(best) && b.w * b.h < best.w * best.h)) best = b;
  }
  return best;
}

/**
 * Sends the cat to one target at a time. A new target replaces the pending one and calls `stop` (a walk ends where the
 * cat is; a jump still lands). Only a plan that runs to its end with nothing pending calls its target's `then`, once.
 */
export function runner<T extends { then?: () => Promise<void> }>(plan: (t: T) => Step[], step: (s: Step) => Promise<unknown>, stop: () => void): (t: T) => void {
  let pending: T | undefined;
  let running = false;
  const run = async () => {
    running = true;
    try {
      while (pending) {
        const t = pending;
        pending = undefined;
        for (const s of plan(t)) {
          if (pending) break;
          await step(s);
        }
        if (!pending) await t.then?.();
      }
    } finally {
      running = false; // an error must not leave the cat deaf to clicks
    }
  };
  return (t) => {
    pending = t;
    stop();
    if (!running) void run();
  };
}

/** True when `a` and `b` are the same click target: the same object, or the same `key` (drawn again by a refresh). */
export const same = (a?: { key?: string }, b?: { key?: string }): boolean => a === b || (a?.key !== undefined && a.key === b?.key);

/** `t` as drawn now: the target of the same key in `now` (undefined when gone since); a target without a key is itself. */
export const current = <T extends { key?: string }>(t: T, now: T[]): T | undefined => (t.key === undefined ? t : now.find((x) => same(x, t)));

/**
 * What the cat remembers within one night: where it stood when its room last shut down, the door it last left each room
 * by, and `via`, the door it has just walked out through (none after a trip on the Map).
 */
export interface Kept { night: number; area?: string; cat?: Cat; exits: Record<string, Door>; via?: Door }

/**
 * The door of `room` (area `area`) that matches `via`, a door of `left`, the room left: it leads back there, and pairs by
 * name ("A10-john" with "A09-john"). None when `left` has only one door here (A02 to A01): the name says nothing then.
 */
const matching = (room: Room, area: string, via: Door | undefined, from: string | undefined, left?: Room): Door | undefined => {
  const tail = (d: Door) => (d.key ?? d.to).slice(d.to.length);
  if (left && left.doors.filter((d) => d.to === area).length < 2) return undefined;
  return via && room.doors.find((d) => d.to === from && tail(d) === tail(via));
};

/**
 * Where the cat starts in `area`: where it stood there, the same night; else at the door back to the room it came from
 * (the one matching the door it walked out through, else the door it left this room by, if that one leads there), with that door, so it can come out of it; else at `spot`.
 * `left`: the walk data of the room it came from.
 */
export function startAt(room: Room, area: string, night: number, kept: Kept, spot: Point, left?: Room): { cat: Cat; door?: Door } {
  const set = (p: Point): Cat => ({ x: p.x, y: p.y, facing: 1 });
  if (kept.night !== night) return { cat: set(spot) };
  if (kept.area === area && kept.cat) return { cat: kept.cat };
  const back = [matching(room, area, kept.via, kept.area, left), kept.exits[area], ...room.doors].find((d) => d?.to === kept.area);
  return back ? { cat: set(anchorOf(room, back)), door: back } : { cat: set(spot) };
}
