// How a room fills the screen (step 5.4; spec "Screens: in a room"). Pure, so tests can check it without Phaser.
// The canvas fills the screen (Scale.EXPAND in main.ts): the 1920 by 1080 page always fits inside it, and a screen of
// another shape adds canvas round it. A room's camera zooms its painting until it covers the canvas, trimmed at the
// edges, but never so far that the room's safe area (its hotspots, painted doors, people and stand cells) leaves the
// screen. Every other scene, and the windows over a room, use the page: 1920 by 1080, centred, as before.
import type { Box, Layout, Point } from '../rooms.ts';
import { pxPerCm, ROOMS } from '../rooms.ts';
import { STANDS } from '../stands.ts';
import { WALKS } from '../walk/index.ts';
import { inDoorway } from '../movement.ts';

export const ART = { w: 1920, h: 1080 };
/** Kept clear round the safe area, in room pixels: a glow's ring, a tag's plate. */
const MARGIN = 24;
/** A door tag's half size at the doorway, in room pixels: its plate stays on screen too. */
const TAG = { w: 120, h: 30 };
/** A person's height in cm, for the top of their figure. */
const TALL = 180;

/** What the room camera shows: its zoom and the room pixels it sees (x, y, w, h). `covers`: the painting fills the screen. */
export interface View extends Box { zoom: number; covers: boolean }

/** The canvas size for a screen of `sw` by `sh` CSS pixels under Scale.EXPAND: the page fits, the rest is added. */
export function canvasFor(sw: number, sh: number): { w: number; h: number } {
  return sw / sh >= ART.w / ART.h ? { w: Math.round((ART.h * sw) / sh), h: ART.h } : { w: ART.w, h: Math.round((ART.w * sh) / sw) };
}

/** The box round every point, grown by `m`. */
function around(points: Point[], m: number): Box {
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x = Math.min(...xs) - m, y = Math.min(...ys) - m;
  return { x, y, w: Math.max(...xs) + m - x, h: Math.max(...ys) + m - y };
}

/**
 * What must stay on screen in room `area`: every hotspot, each painted door's tag, each person standing there (feet to
 * head), and every cell the cat stands on to reach an item. Edge exits are left out: their tags follow the screen's edge.
 * Clipped to the painting.
 */
export function safeArea(area: string, layout: Layout | undefined = ROOMS[area]): Box {
  const walk = WALKS[area];
  const pts: Point[] = [];
  for (const h of layout?.hotspots ?? []) pts.push({ x: h.x, y: h.y }, { x: h.x + h.w, y: h.y + h.h });
  for (const d of walk?.doors ?? []) {
    if (!inDoorway(walk!, d)) continue;
    const t = d.tag ?? { x: d.x + d.w / 2, y: d.y + d.h / 2 };
    pts.push({ x: t.x - TAG.w, y: t.y - TAG.h }, { x: t.x + TAG.w, y: t.y + TAG.h });
  }
  for (const p of Object.values(STANDS[area] ?? {})) pts.push(p, { x: p.x, y: p.y - pxPerCm(p.y) * TALL });
  for (const g of Object.values(walk?.grid.items ?? {})) pts.push(g);
  if (!pts.length) return { x: 0, y: 0, ...ART };
  const b = around(pts, MARGIN);
  const x = Math.max(0, b.x), y = Math.max(0, b.y);
  return { x, y, w: Math.min(ART.w, b.x + b.w) - x, h: Math.min(ART.h, b.y + b.h) - y };
}

/** Moves a span of length `len` (start `at`) the least to contain [lo, lo + size], then keeps it on the painting if it fits. */
function place(len: number, art: number, lo: number, size: number): number {
  if (len >= art) return (art - len) / 2; // wider than the painting: centred, with bands
  let at = (art - len) / 2; // centred on the painting
  at = Math.min(at, lo); // the safe area's start in view
  at = Math.max(at, lo + size - len); // and its end
  return Math.min(Math.max(at, 0), art - len);
}

/** The room camera for a canvas of `cw` by `ch` and the room's safe area: the largest zoom that covers and keeps it in view. */
export function roomView(cw: number, ch: number, safe: Box): View {
  const cover = Math.max(cw / ART.w, ch / ART.h), fit = Math.min(cw / ART.w, ch / ART.h);
  const keep = Math.min(cw / safe.w, ch / safe.h);
  const zoom = Math.max(fit, Math.min(cover, keep));
  const w = cw / zoom, h = ch / zoom;
  return { zoom, w, h, x: place(w, ART.w, safe.x, safe.w), y: place(h, ART.h, safe.y, safe.h), covers: zoom >= cover - 1e-9 };
}

/**
 * Where a door's tag of w by h (room pixels) goes: inside the part of the door's box the camera shows (below `top` room
 * pixels of the view, kept for the plaque and the menu), as near `want` as it can. Undefined when the tag does not fit
 * there: the door is not in the picture (stage 5b, board 10), so it has no tag.
 */
export function tagSpot(door: Box, v: Box, w: number, h: number, want: Point, top = 0): Point | undefined {
  const x0 = Math.max(door.x, v.x), x1 = Math.min(door.x + door.w, v.x + v.w);
  const y0 = Math.max(door.y, v.y + top), y1 = Math.min(door.y + door.h, v.y + v.h);
  if (x1 - x0 < w - 0.5 || y1 - y0 < h - 0.5) return undefined;
  return { x: Math.min(Math.max(want.x, x0 + w / 2), x1 - w / 2), y: Math.min(Math.max(want.y, y0 + h / 2), y1 - h / 2) };
}

/**
 * Where a door's tag of w by h, now at `at`, goes so that it covers none of `avoid` (people, clue glows, the plaque, the
 * menu, Skip, other tags; stage 5c A4, stage 5d): where it is if it covers nothing, else elsewhere on its doorway (nearest
 * first), else above it, beside it (left, then right), past what is in the way, or below it, inside `v` below `top` and
 * never further from the doorway than its own width. When no spot is clear, the one that covers least.
 */
export function tagClear(door: Box, v: Box, w: number, h: number, at: Point, avoid: Box[], top = 0): Point {
  const cover = (p: Point) => avoid.reduce((sum, b) => sum + Math.max(0, Math.min(p.x + w / 2, b.x + b.w) - Math.max(p.x - w / 2, b.x)) * Math.max(0, Math.min(p.y + h / 2, b.y + b.h) - Math.max(p.y - h / 2, b.y)), 0);
  if (!cover(at)) return at;
  const g = 8; // room pixels between the tag and what it moves off
  const seen = (p: Point) => p.x - w / 2 >= v.x - 0.5 && p.x + w / 2 <= v.x + v.w + 0.5 && p.y - h / 2 >= v.y + top - 0.5 && p.y + h / 2 <= v.y + v.h + 0.5;
  const near = (p: Point) => Math.max(door.x - (p.x + w / 2), p.x - w / 2 - (door.x + door.w), door.y - (p.y + h / 2), p.y - h / 2 - (door.y + door.h)) <= Math.max(w, h);
  const steps = (c: number, lo: number, hi: number, s: number) => { // c, then every half tag from it, inside lo..hi
    const out = new Set<number>();
    for (let n = -Math.ceil((hi - lo) / s); n <= Math.ceil((hi - lo) / s); n++) out.add(Math.min(Math.max(c + n * s, lo), Math.max(lo, hi)));
    return [...out];
  };
  const inside = steps(at.y, door.y + h / 2, door.y + door.h - h / 2, h / 2).flatMap((y) => steps(at.x, door.x + w / 2, door.x + door.w - w / 2, w / 2).map((x) => ({ x, y })))
    .sort((p, q) => Math.hypot(p.x - at.x, p.y - at.y) - Math.hypot(q.x - at.x, q.y - at.y));
  const spots = [...inside, { x: at.x, y: door.y - h / 2 - g }, { x: door.x - w / 2 - g, y: at.y }, { x: door.x + door.w + w / 2 + g, y: at.y }];
  for (const b of avoid.filter((b) => at.x - w / 2 < b.x + b.w && at.x + w / 2 > b.x && at.y - h / 2 < b.y + b.h && at.y + h / 2 > b.y)) { // past what is in the way
    spots.push({ x: at.x, y: b.y - h / 2 - g }, { x: b.x - w / 2 - g, y: at.y }, { x: b.x + b.w + w / 2 + g, y: at.y }, { x: at.x, y: b.y + b.h + h / 2 + g });
  }
  spots.push({ x: at.x, y: door.y + door.h + h / 2 + g });
  const ok = spots.filter((p) => seen(p) && near(p));
  return ok.find((p) => !cover(p)) ?? ok.reduce<Point | undefined>((best, p) => (!best || cover(p) < cover(best) ? p : best), undefined) ?? at;
}

/** Where the page (1920 by 1080, centred) sits on a canvas of `cw` by `ch`: its top-left corner in canvas pixels. */
export const pageOffset = (cw: number, ch: number): Point => ({ x: (cw - ART.w) / 2, y: (ch - ART.h) / 2 });

/** A room point as a page point (for windows and bubbles drawn over the room). */
export function roomToPage(v: View, cw: number, ch: number, p: Point): Point {
  const o = pageOffset(cw, ch);
  return { x: (p.x - v.x) * v.zoom - o.x, y: (p.y - v.y) * v.zoom - o.y };
}
