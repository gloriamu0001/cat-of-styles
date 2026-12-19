// The floor plan as pure data (proposal section 8.5) and its click logic. FloorPlan.ts draws it over the painted map.
import type { GameState, PublicContent } from '../shared/content.ts';
import { evaluate, route, waiting } from '../shared/engine.ts';
import { K, px } from './ui/styles.ts';

export type Floor = 'ground' | 'first';
export type Pt = readonly [number, number];
/**
 * A room on the painted map, in pixels of its 3840 by 2160 sheet (docs/art/map-rooms.json). `label`: where
 * its name and markers go; without one, a second outline of an area, drawn without them (Alfred's room, part of A02).
 */
export interface PlanRoom { area: string; floor: Floor; points: Pt[]; label?: Pt }

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export const PLAN: { rooms: PlanRoom[]; shut: PlanRoom[]; bolt: { floor: Floor; at: Pt } } = {
  rooms: [
    { area: 'A01', floor: 'ground', points: rect(1893, 1164, 2487, 1866), label: [2190, 1515] }, // the hall: the cat's floor in A01
    { area: 'A01', floor: 'first', points: rect(1893, 100, 2487, 802), label: [2190, 451] }, // the gallery
    { area: 'A04', floor: 'ground', points: rect(1380, 1164, 1893, 1542), label: [1636, 1353] },
    { area: 'A05', floor: 'ground', points: rect(2487, 1164, 3135, 1488), label: [2811, 1326] },
    { area: 'A06', floor: 'ground', points: rect(2487, 1542, 3135, 1866), label: [2811, 1704] },
    { area: 'A07', floor: 'ground', points: rect(705, 1164, 1245, 1812), label: [975, 1488] },
    { area: 'A02', floor: 'first', points: rect(2487, 100, 2865, 478), label: [2676, 289] }, // Emily's room
    { area: 'A02', floor: 'first', points: rect(2487, 478, 2865, 694) }, // Alfred's room (Gloria: it stays in A02)
    { area: 'A03', floor: 'first', points: rect(2865, 100, 3135, 478), label: [3000, 289] },
    { area: 'A09', floor: 'first', points: [[1245, 532], [1893, 532], [1893, 343], [1758, 343], [1758, 397], [1245, 397]], label: [1589, 457] },
    { area: 'A10', floor: 'first', points: [[1461, 802], [1893, 802], [1893, 532], [1720, 532], [1720, 597], [1634, 597], [1634, 532], [1461, 532]], label: [1677, 672] },
    // The garden last, so the house wins on their shared walls: the lawn above and below the house, as far as the view shows.
    { area: 'A08', floor: 'ground', points: rect(690, 970, 3150, 1164), label: [2190, 1067] },
    { area: 'A08', floor: 'ground', points: [[690, 1812], [1245, 1812], [1245, 1866], [3150, 1866], [3150, 2060], [690, 2060]] },
  ],
  shut: [{ area: 'lawrence', floor: 'first', points: rect(1245, 532, 1461, 802) }], // Lawrence's room: hatched, no name, no click
  bolt: { floor: 'first', at: [2865, 324] }, // Emily's door to Cynthia's room: the painting shows a plain door, so the bolt is drawn
};

/** Where the painted sheet goes on screen: the shared Window's paper, both floors at once (spec: Map), cut a little at the bottom. */
const F = px(10); // the Window's frame
/** ui/Window.ts's WINDOW (tests/plan.test.ts checks it): that file needs Phaser, which this one must not load. */
export const WINDOW = K > 1 ? { x: 58, y: 32, w: 1804, h: 1016 } : { x: 192, y: 133, w: 1536, h: 864 };
export const MAP_AREA = { x: WINDOW.x + F, y: WINDOW.y + F, w: WINDOW.w - 2 * F, h: WINDOW.h - 2 * F };
/** Screen pixels per sheet pixel: the sheet's full 3840 px width fills the paper. */
export const MAP_SCALE = MAP_AREA.w / 3840;
export const toScreen = ([x, y]: Pt): Pt => [MAP_AREA.x + x * MAP_SCALE, MAP_AREA.y + y * MAP_SCALE];
export const toSheet = ([x, y]: Pt): Pt => [(x - MAP_AREA.x) / MAP_SCALE, (y - MAP_AREA.y) / MAP_SCALE];

/** Even-odd ray test: is (x, y) inside the polygon? */
const inside = (pts: Pt[], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** The area under a point of a floor, in sheet pixels; the garden only where no room is, since it comes last. */
export function roomAt(floor: Floor, x: number, y: number): string | undefined {
  return PLAN.rooms.find((r) => r.floor === floor && inside(r.points, x, y))?.area;
}

/** The floor the map opens on for an area: that of its first named room (A01: the hall). */
export const floorOf = (area: string): Floor => PLAN.rooms.find((r) => r.area === area && r.label)?.floor ?? 'ground';

/** The cat's own area, or one `route` finds a way to. */
export function isOpen(pub: PublicContent, s: GameState, area: string): boolean {
  return area === s.area || route(pub, s, area).length > 0;
}

/**
 * What the cat hears from where it stands (decision 11), as notice cue keys, the call first: a waiting call (EV2's creak)
 * when the cat is not in its room, worded by the cat's floor; then each unheard core scene ready in a room next door,
 * open to the cat, where Poirot is not (a private scene waits for him to be away, R4). Only keys with a cue in content.
 */
export function heard(pub: PublicContent, s: GameState): string[] {
  const out: string[] = [];
  const call = waiting(pub, s);
  const ev = call && Object.keys(pub.events).find((k) => pub.events[k] === call);
  if (ev && call.area !== s.area) out.push(`notice:${ev.toLowerCase()}:${floorOf(s.area) === 'first' ? 'up' : 'down'}`);
  const next = pub.areas.find((a) => a.id === s.area)?.connects ?? [];
  for (const sc of pub.scenes) {
    if (sc.tier !== 'core' || s.notebook.includes(sc.id) || !next.includes(sc.area) || (!sc.withPoirot && s.poirot === sc.area)) continue;
    if (evaluate(sc.needs, { ...s, area: sc.area }) && isOpen(pub, s, sc.area)) out.push(`notice:scene:${sc.id}`);
  }
  return out.filter((k) => pub.cues[k]);
}

export type PlanClick = { travel: string[] } | { closed: string } | { here: true } | undefined;

/** What a click at sheet point (x, y) does: travel through open rooms, "not open yet", or nothing. The floors lie apart on the sheet. */
export function planClick(pub: PublicContent, s: GameState, x: number, y: number, label?: string): PlanClick {
  const area = roomAt('first', x, y) ?? roomAt('ground', x, y) ?? label; // a room's name may stand out over its walls
  if (!area) return undefined;
  if (area === s.area) return { here: true };
  return isOpen(pub, s, area) ? { travel: route(pub, s, area) } : { closed: area };
}
