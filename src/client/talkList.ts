// Pure helpers for the talk topic list (spec: Talking; board Talk), kept free of Phaser so tests can check them.
import type { GameState, PublicContent } from '../shared/content.ts';

export type RowKind = 'asked' | 'new' | 'plain';

/**
 * How a topic row looks: asked (all its lines heard: a tick, faded), new (a red dot: it opened because of something found
 * or done, or a heard topic has a new line), or plain (on offer from the start).
 */
export function rowKind(pub: PublicContent, s: GameState, ids: string[]): RowKind {
  const heard = ids.filter((id) => s.notebook.includes(id));
  if (heard.length === ids.length) return 'asked';
  return heard.length || ids.some((id) => pub.lines.find((l) => l.id === id)?.needs) ? 'new' : 'plain';
}

/** At most this many questions show at a time; the list scrolls for more (stage 5b, board 11). */
export const MAX_ROWS = 3;

/** How many rows show from `start`: up to MAX_ROWS, fewer when their heights pass `room`, never none. */
export function shownRows(heights: number[], start: number, room: number, gap = 0): number {
  let n = 0, used = 0;
  while (start + n < heights.length && n < MAX_ROWS && (n === 0 || used + gap + heights[start + n] <= room)) used += (n ? gap : 0) + heights[start + n++];
  return n;
}

/** The first row shown after scrolling `by` rows from `start`, kept so the last rows fill the list. */
export const scrolled = (start: number, by: number, total: number, shown: number): number => Math.max(0, Math.min(start + by, total - shown));

/** The band the list stays in: under the folded menu, above the bottom edge. */
export const BAND = { top: 150, bottom: 1030, edge: 24 };

/**
 * Where the list goes: its left x and the top y of each row, the heading (`head` tall) above the first row. Beside the
 * person (`fig`, the top centre of their figure), on the side away from Poirot (`poirotX`) when it fits on the page, else
 * the other side, past Poirot; without Poirot, toward the middle. It starts level with the person's chest and moves up, then closes
 * its gaps, to stay inside BAND (or `opts.band`: a phone's, nearly the whole page).
 */
export function listLayout(fig: { x: number; y: number } | undefined, poirotX: number | undefined, width: number, heights: number[],
  opts: { head: number; gap: number; side: number; chest: number; band?: { top: number; bottom: number; left?: number; right?: number } }): { x: number; head: number; rows: number[] } {
  const band: { top: number; bottom: number; left?: number; right?: number } = opts.band ?? BAND;
  const cx = fig?.x ?? 960;
  const minX = band.left ?? BAND.edge, maxX = band.right ?? 1920 - BAND.edge; // a phone's band reaches the canvas round the page
  const px = poirotX ?? cx; // on Poirot's side (no room on the other) the list goes past him, not over him
  const right = Math.max(cx, px) + opts.side, left = Math.min(cx, px) - opts.side - width;
  const fitsRight = right + width <= maxX, fitsLeft = left >= minX;
  const wantRight = poirotX === undefined ? cx < 960 : poirotX < cx;
  const rowsH = heights.reduce((a, b) => a + b, 0);
  // Review fix M6: the list goes over the person's own head, centred on them, when it fits there whole with its gaps,
  // so it can only be theirs; else beside them, on the side away from Poirot; only then past Poirot.
  const full = opts.head + rowsH + opts.gap * Math.max(0, heights.length - 1), overHead = fig ? fig.y - 20 - full : -Infinity;
  if (fig && overHead >= band.top) {
    const ox = Math.min(Math.max(cx - width / 2, minX), maxX - width);
    const rows: number[] = [];
    let oy = overHead + opts.head;
    for (const h of heights) { rows.push(oy); oy += h + opts.gap; }
    return { x: ox, head: overHead, rows };
  }
  let x = fig === undefined ? 960 - width / 2 : wantRight ? (fitsRight || !fitsLeft ? right : left) : (fitsLeft || !fitsRight ? left : right);
  x = Math.min(Math.max(x, minX), maxX - width);
  const room = band.bottom - band.top - opts.head - rowsH;
  const gap = heights.length > 1 ? Math.max(0, Math.min(opts.gap, room / (heights.length - 1))) : 0;
  const total = opts.head + rowsH + gap * (heights.length - 1);
  const start = Math.max(band.top, Math.min((fig?.y ?? 300) + opts.chest, band.bottom - total));
  const rows: number[] = [];
  let y = start + opts.head;
  for (const h of heights) { rows.push(y); y += h + gap; }
  return { x, head: start, rows };
}
