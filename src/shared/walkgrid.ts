// The walk grid of one room (plan step 2B.1, interface build spec "Walking"): content/public/walkgrid/A0N.json.
// Pixels on the 1920 by 1080 room picture. Format and rules: docs/spec/walkgrid.md.

export type Pt = [number, number];
/** One grid row: cells of width w from x 0, covering y-h .. y. cells: one char per cell, '.' walkable, '#' blocked. */
export interface Row { y: number; h: number; w: number; depth: number; cells: string }
/** walk: stand there; jump: jump from there to `to` (a furniture top); crawl: squeeze under from there; sniff, paw: do it there. */
export type Action = 'walk' | 'jump' | 'crawl' | 'sniff' | 'paw';
export interface Anchor { x: number; y: number }
export interface ItemAnchor extends Anchor { action: Action; to?: Anchor }
export interface WalkGrid {
  room: string;
  image: string;
  floor: Pt[];                                         // traced on the painting, the walkable floor's outline
  obstacles: { name: string; polygon: Pt[] }[];        // furniture footprints on the floor, cut out of it
  items: Record<string, ItemAnchor>;                   // every hotspot item of the room (src/client/rooms.ts)
  doors: Record<string, Anchor & { to?: string; edge?: 'left' | 'right' | 'back' | 'front' }>; // keyed by the room the door leads to, or any name with `to` when two doors lead to one room; edge: an exit with no painted door
  people: Record<string, Anchor>;                      // every person who stands here (src/client/stands.ts)
  poirot: Anchor;                                      // where Poirot stands (rooms.ts `door`)
  start: Anchor;                                       // where the cat appears when no door applies
  rows: Row[];                                         // made by tools/walkgrid.ts from floor and obstacles; never edit by hand
}

/** Every room camera: eye 150 cm up, level, horizon at y 450; people's feet today are at y 880, where depth is 1. */
export const HORIZON = 450;
export const FRONT = 880;
export const CELL_AT_FRONT = 40;
export const depthAt = (y: number): number => (y - HORIZON) / (FRONT - HORIZON);

export function inside(p: Pt, poly: Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

const walkable = (g: Pick<WalkGrid, 'floor' | 'obstacles'>, p: Pt) => inside(p, g.floor) && !g.obstacles.some((o) => inside(p, o.polygon));

/**
 * The rows for a floor: from the floor's lowest point (or the picture's bottom) up to its highest, each row
 * CELL_AT_FRONT x depth wide and half as tall. A cell is walkable when its centre and its bottom centre are.
 * shortcut: rows are half as tall as wide, not true ground squares; measure the camera's focal length if depth looks wrong.
 */
export function makeRows(g: Pick<WalkGrid, 'floor' | 'obstacles'>): Row[] {
  const ys = g.floor.map((p) => p[1]);
  const top = Math.max(Math.min(...ys), HORIZON + 10), rows: Row[] = [];
  for (let y = Math.min(Math.max(...ys), 1080); y > top;) {
    const depth = Math.round(depthAt(y) * 1000) / 1000;
    const w = Math.max(8, Math.round(CELL_AT_FRONT * depth)), h = Math.max(4, Math.round(w / 2));
    let cells = '';
    for (let x = 0; x < 1920; x += w) cells += walkable(g, [x + w / 2, y - h / 2]) && walkable(g, [x + w / 2, y - 1]) ? '.' : '#';
    rows.push({ y, h, w, depth, cells });
    y -= h;
  }
  return rows;
}

/** The [row, column] of the cell holding a point, or undefined when the point is off the grid. */
export function cellOf(rows: Row[], p: Anchor): [number, number] | undefined {
  const r = rows.findIndex((row) => p.y <= row.y && p.y > row.y - row.h);
  if (r < 0) return undefined;
  const c = Math.floor(p.x / rows[r].w);
  return c >= 0 && c < rows[r].cells.length ? [r, c] : undefined;
}

export const open = (rows: Row[], [r, c]: [number, number]): boolean => rows[r]?.cells[c] === '.';

/** Neighbours: left and right in the row, and every cell of the next row up or down that overlaps in x. */
export function neighbours(rows: Row[], [r, c]: [number, number]): [number, number][] {
  const out: [number, number][] = [[r, c - 1], [r, c + 1]];
  const x0 = c * rows[r].w, x1 = x0 + rows[r].w;
  for (const n of [r - 1, r + 1]) {
    const row = rows[n];
    if (!row) continue;
    for (let k = Math.floor(x0 / row.w); k * row.w < x1; k++) out.push([n, k]);
  }
  return out.filter((q) => open(rows, q));
}

/** Every walkable cell reachable from `from` (keys "r,c"). */
export function reach(rows: Row[], from: [number, number]): Set<string> {
  const seen = new Set([from.join()]), todo = [from];
  while (todo.length) for (const n of neighbours(rows, todo.pop()!)) if (!seen.has(n.join())) { seen.add(n.join()); todo.push(n); }
  return seen;
}

/** The centre of cell [r, c]. */
export const centre = (rows: Row[], [r, c]: [number, number]): Anchor => ({ x: c * rows[r].w + rows[r].w / 2, y: rows[r].y - rows[r].h / 2 });

/** The point itself when it stands on a walkable cell, else the centre of the nearest walkable cell (undefined on an empty grid). */
export function nearestOpen(rows: Row[], p: Anchor): Anchor | undefined {
  const at = cellOf(rows, p);
  if (at && open(rows, at)) return p;
  let best: Anchor | undefined, d = Infinity;
  rows.forEach((row, r) => {
    for (let c = 0; c < row.cells.length; c++) {
      if (row.cells[c] !== '.') continue;
      const q = centre(rows, [r, c]), e = Math.hypot(q.x - p.x, q.y - p.y);
      if (e < d) { d = e; best = q; }
    }
  });
  return best;
}

/** True when segments p1-p2 and q1-q2 cross or touch. */
function crosses(p1: Anchor, p2: Anchor, q1: Anchor, q2: Anchor): boolean {
  const side = (a: Anchor, b: Anchor, c: Anchor) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  const on = (a: Anchor, b: Anchor, c: Anchor) => Math.min(a.x, b.x) <= c.x && c.x <= Math.max(a.x, b.x) && Math.min(a.y, b.y) <= c.y && c.y <= Math.max(a.y, b.y);
  const d1 = side(q1, q2, p1), d2 = side(q1, q2, p2), d3 = side(p1, p2, q1), d4 = side(p1, p2, q2);
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  return (d1 === 0 && on(q1, q2, p1)) || (d2 === 0 && on(q1, q2, p2)) || (d3 === 0 && on(p1, p2, q1)) || (d4 === 0 && on(p1, p2, q2));
}

/**
 * True when the straight line a to b runs over walkable cells only, and outside every obstacle given. Exact: every cell
 * the line touches in each row it crosses, and every obstacle edge (a leg narrower than a cell leaves its cells walkable,
 * so the line must miss the leg itself).
 */
export function clear(rows: Row[], a: Anchor, b: Anchor, obstacles: { polygon: Pt[] }[] = []): boolean {
  if (!rows.length) return false;
  const lo = Math.min(a.y, b.y), hi = Math.max(a.y, b.y);
  if (hi > rows[0].y || lo <= rows.at(-1)!.y - rows.at(-1)!.h) return false; // off the grid, above or below
  for (const row of rows) {
    const top = row.y - row.h;
    if (hi <= top || lo > row.y) continue; // the band is top (exclusive) to row.y, as in cellOf
    // The line's x span inside this row's band.
    const at = (y: number) => (a.y === b.y ? a.x : a.x + ((b.x - a.x) * (Math.min(Math.max(y, lo), hi) - a.y)) / (b.y - a.y));
    const ends = a.y === b.y ? [a.x, b.x] : [at(top), at(row.y)];
    const x0 = Math.min(...ends), x1 = Math.max(...ends);
    for (let c = Math.floor(x0 / row.w); c <= Math.floor(x1 / row.w); c++) if (row.cells[c] !== '.') return false;
  }
  for (const o of obstacles) {
    if (inside([a.x, a.y], o.polygon)) return false;
    for (let i = 0, j = o.polygon.length - 1; i < o.polygon.length; j = i++) {
      const [xi, yi] = o.polygon[i], [xj, yj] = o.polygon[j];
      if (crosses(a, b, { x: xi, y: yi }, { x: xj, y: yj })) return false;
    }
  }
  return true;
}

/**
 * The way from `from` to `to` over walkable cells: A* between cell centres, then pulled tight (each point is the farthest
 * one in a clear straight line). Returns the turning points after `from`, ending exactly at `to`; [] when already there,
 * undefined when either end is off the walkable cells or no way exists.
 */
export function findPath(rows: Row[], from: Anchor, to: Anchor, obstacles: { polygon: Pt[] }[] = []): Anchor[] | undefined {
  const a = cellOf(rows, from), b = cellOf(rows, to);
  if (!a || !b || !open(rows, a) || !open(rows, b)) return undefined;
  if (from.x === to.x && from.y === to.y) return [];
  const key = (q: [number, number]) => q.join();
  const dist = (p: Anchor, q: Anchor) => Math.hypot(p.x - q.x, p.y - q.y);
  const goal = centre(rows, b);
  const g = new Map([[key(a), 0]]), back = new Map<string, [number, number]>(), done = new Set<string>();
  const todo: { q: [number, number]; f: number }[] = [{ q: a, f: dist(centre(rows, a), goal) }];
  let found = key(a) === key(b);
  while (todo.length && !found) {
    let i = 0;
    for (let j = 1; j < todo.length; j++) if (todo[j].f < todo[i].f) i = j;
    const { q } = todo.splice(i, 1)[0];
    if (done.has(key(q))) continue;
    if (key(q) === key(b)) { found = true; break; }
    done.add(key(q));
    for (const n of neighbours(rows, q)) {
      if (!clear(rows, centre(rows, q), centre(rows, n), obstacles)) continue; // past a thin leg
      const cost = g.get(key(q))! + dist(centre(rows, q), centre(rows, n));
      if (cost < (g.get(key(n)) ?? Infinity)) {
        g.set(key(n), cost);
        back.set(key(n), q);
        todo.push({ q: n, f: cost + dist(centre(rows, n), goal) });
      }
    }
  }
  if (!found) return undefined;
  const cells: Anchor[] = [];
  for (let q: [number, number] | undefined = b; q && key(q) !== key(a); q = back.get(key(q))) cells.unshift(centre(rows, q));
  if (key(a) !== key(b)) cells.unshift(centre(rows, a)); // A* checked centre to centre only: with no clear shortcut, go by the start cell's centre
  cells.push(to); // the exact end, inside the last cell
  const out: Anchor[] = [];
  let here = from;
  for (let i = 0; i < cells.length;) {
    let k = cells.length - 1;
    while (k > i && !clear(rows, here, cells[k], obstacles)) k--;
    out.push(cells[k]);
    here = cells[k];
    i = k + 1;
  }
  return out;
}
