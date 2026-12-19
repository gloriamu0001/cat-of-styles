// Scrolling (Gloria's review, rule 1: scroll, never pages): one list or long text that moves inside a box. The wheel and a
// drag (mouse or finger) over the box, and the arrow, Page and Home/End keys move it; a gilt bar on the right and a
// chevron at the bottom show that there is more. Only the box shows (a mask); rows wholly outside it are hidden, so their
// clicks are gone too. Shared by the notebook, the evidence card and Who's who.
import * as Phaser from 'phaser';
import type { Box } from '../rooms.ts';
import { hex, PALETTE, px } from './styles.ts';

export interface Scroller {
  /** Add the rows here, in page coordinates, with the first at `box.y`; then call `size`. */
  content: Phaser.GameObjects.Container;
  /** Sets the content's full height and keeps the scroll inside it. */
  size: (h: number) => void;
  /** Scrolls so that `y` (content, from its top) is the top of the box. */
  to: (y: number) => void;
  /** How far it is scrolled now. */
  top: () => number;
  /** True after a drag, until the next press: a row's click handler skips the click that ended a drag. */
  dragged: () => boolean;
  /** Whether a pointer is inside the box (a row partly outside it takes no click there). */
  inView: (p: Phaser.Input.Pointer) => boolean;
}

const live: { scene: Phaser.Scene; box: Box; s: Scroller; on: () => boolean }[] = [];
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/**
 * A scroller in `box` (page coordinates), its content and hint added to `parent`. `step` is one arrow key (default
 * about a line). The newest scroller in a scene gets the keys; the wheel goes to the newest one under the pointer.
 * Everything goes when `parent` (or the content) is destroyed.
 */
export function scroller(scene: Phaser.Scene, parent: Phaser.GameObjects.Container, box: Box, step = px(40)): Scroller {
  const content = scene.add.container(0, 0);
  // The camera that draws page coordinates: a room's page camera (its main one is the zoomed room), else the main one.
  // Scale.EXPAND makes the canvas wider or taller than the page, so pointers are converted through it.
  const cam = scene.cameras.getCamera('page') ?? scene.cameras.main;
  const at = (p: Phaser.Input.Pointer) => p.positionToCamera(cam) as Phaser.Math.Vector2;
  const shape = scene.make.graphics({}, false).fillStyle(0xffffff).fillRect(box.x, box.y, box.w, box.h);
  if (scene.renderer.type === Phaser.WEBGL) content.enableFilters().filters?.external.addMask(shape, false, cam);
  else content.setMask(shape.createGeometryMask());
  const bar = scene.add.rectangle(box.x + box.w - px(3), box.y, px(4), 0, hex(PALETTE.gilt)).setOrigin(0.5, 0).setVisible(false);
  // Under the bar's foot, just below the box, so it covers no text.
  const more = scene.add.text(box.x + box.w - px(3), box.y + box.h, '⌄', { fontFamily: 'Georgia, serif', fontSize: px(24), color: PALETTE.gilt })
    .setOrigin(0.5, 0.45).setVisible(false);
  parent.add([content, bar, more]);

  let full = 0, y = 0, drag: number | undefined, moved = false;
  const max = () => Math.max(0, full - box.h);
  const to = (v: number) => {
    y = Math.round(clamp(v, 0, max()));
    content.setY(-y);
    for (const o of content.list as (Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.GetBounds & Phaser.GameObjects.Components.Visible)[]) {
      if (!o.getBounds) continue;
      o.setVisible(true);
      const b = o.getBounds();
      o.setVisible(b.bottom > box.y && b.top < box.y + box.h);
    }
    const m = max();
    bar.setVisible(m > 0);
    if (m > 0) { const h = Math.max(px(30), (box.h * box.h) / full); bar.setSize(px(4), h).setY(box.y + (y / m) * (box.h - h)); }
    more.setVisible(m > 0 && y < m - 1);
  };
  const s: Scroller = {
    content, to, top: () => y, dragged: () => moved,
    size: (h) => { full = h; to(y); },
    inView: (p) => { const { x, y: py } = at(p); return x >= box.x && x <= box.x + box.w && py >= box.y && py <= box.y + box.h; },
  };

  const me = { scene, box, s, on: () => content.active && content.visible && !!parent.visible };
  live.push(me);
  const newest = (p?: Phaser.Input.Pointer) => live.filter((l) => l.scene === scene && l.on() && (!p || l.s.inView(p))).at(-1) === me;
  const wheel = (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => { if (newest(p)) to(y + dy); };
  const down = (p: Phaser.Input.Pointer) => { moved = false; drag = s.inView(p) && newest(p) ? at(p).y + y : undefined; };
  const move = (p: Phaser.Input.Pointer) => {
    if (drag === undefined || !p.isDown) return;
    const py = at(p).y;
    if (!moved && Math.abs(drag - y - py) < px(8)) return; // a tap is not a drag
    moved = true;
    to(drag - py);
  };
  const up = () => { drag = undefined; };
  const key = (e: KeyboardEvent) => {
    if (!newest()) return;
    const by: Record<string, number> = { ArrowDown: step, ArrowUp: -step, PageDown: box.h * 0.9, PageUp: -box.h * 0.9, End: full, Home: -full };
    if (by[e.key] !== undefined) to(y + by[e.key]);
  };
  scene.input.on('wheel', wheel);
  scene.input.on('pointerdown', down);
  scene.input.on('pointermove', move);
  scene.input.on('pointerup', up);
  scene.input.keyboard?.on('keydown', key);
  const off = () => {
    live.splice(live.indexOf(me), 1);
    scene.input.off('wheel', wheel);
    scene.input.off('pointerdown', down);
    scene.input.off('pointermove', move);
    scene.input.off('pointerup', up);
    scene.input.keyboard?.off('keydown', key);
    shape.destroy();
    if (bar.active) bar.destroy();
    if (more.active) more.destroy();
  };
  content.once(Phaser.GameObjects.Events.DESTROY, off);
  return s;
}
