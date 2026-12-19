// The cameras behind the full-screen room (step 5.4; see view.ts for the sums). A room scene has two: the room camera
// zooms the painting, the people, the cat, its tags and glows until they cover the canvas; the page camera draws what
// lies over the room (windows, cards, bubbles, subtitles, talk lists: depth PAGE_DEPTH and up) on the 1920 by 1080 page,
// centred, exactly as before. Every other scene sees the page only; the menu's page sits in the canvas's top-right corner.
import * as Phaser from 'phaser';
import type { Point } from '../rooms.ts';
import { ART, pageOffset, roomToPage, roomView, safeArea, type View } from './view.ts';

/** Objects at this depth and up are drawn on the page, over the room; below it they are part of the room. */
export const PAGE_DEPTH = 5;

const views = new WeakMap<Phaser.Scene, View>();
const canvas = (scene: Phaser.Scene) => ({ w: scene.scale.gameSize.width, h: scene.scale.gameSize.height });

/** What `scene`'s room camera shows now; the whole painting, unzoomed, for a scene without one. */
export function viewOf(scene: Phaser.Scene): View {
  return views.get(scene) ?? { x: 0, y: 0, ...ART, zoom: 1, covers: true };
}

/** A point in the room as a point on the page over it (bubbles and talk lists beside a figure). */
export function toPage(scene: Phaser.Scene, p: Point): Point {
  if (!views.has(scene)) return p;
  const c = canvas(scene);
  return roomToPage(viewOf(scene), c.w, c.h, p);
}

/** The menu's page: the canvas's top-right corner, so the menu sits in the screen's corner. */
export function menuPage(scene: Phaser.Scene): Point {
  return { x: canvas(scene).w - ART.w, y: 0 };
}

/** What to add to a point of the centred page to draw it at the same screen spot in `scene`: the menu's page (Hud) sits in the corner. */
export function centredIn(scene: Phaser.Scene): Point {
  if (scene.sys.settings?.key !== 'Hud') return { x: 0, y: 0 };
  const c = canvas(scene), o = pageOffset(c.w, c.h), m = menuPage(scene);
  return { x: o.x - m.x, y: o.y - m.y };
}

/**
 * Before each frame, points every running scene but the rooms at the page: centred on the canvas, or for the menu
 * (`corner`), in the canvas's top-right corner. Cheap and idempotent, so no scene needs its own hook.
 */
export function pageCameras(game: Phaser.Game, rooms: string[], corner: string): void {
  game.events.on(Phaser.Core.Events.PRE_RENDER, () => {
    for (const scene of game.scene.getScenes(false)) { // paused ones too: they still show under a window
      const key = scene.sys.settings.key, cam = scene.cameras.main, c = canvas(scene);
      if (rooms.includes(key) || !cam) continue;
      cam.setSize(c.w, c.h);
      if (key === corner) cam.setScroll(-menuPage(scene).x, 0);
      else cam.centerOn(ART.w / 2, ART.h / 2);
    }
  });
}

/**
 * The room's two cameras for `area`. `onResize` runs after a change of the screen's shape has moved the cameras (the
 * room puts its plaque and tags back on screen).
 */
export function roomCameras(scene: Phaser.Scene, area: string, onResize: () => void): void {
  const room = scene.cameras.main;
  const page = scene.cameras.add(0, 0, canvas(scene).w, canvas(scene).h, false, 'page');
  const safe = safeArea(area);
  const fit = () => {
    const c = canvas(scene), v = roomView(c.w, c.h, safe);
    views.set(scene, v);
    room.setSize(c.w, c.h).setZoom(v.zoom).centerOn(v.x + v.w / 2, v.y + v.h / 2);
    const o = pageOffset(c.w, c.h);
    page.setSize(c.w, c.h).setScroll(-o.x, -o.y);
  };
  fit();
  // Each frame, before drawing: what sits on the page skips the room camera, the rest skips the page camera. Children
  // of a container follow it. Input goes by the same filter.
  const sort = () => {
    for (const o of scene.children.list) o.cameraFilter = (o as unknown as { depth: number }).depth >= PAGE_DEPTH ? room.id : page.id;
  };
  sort();
  const resized = () => { fit(); onResize(); };
  scene.events.on(Phaser.Scenes.Events.PRE_RENDER, sort);
  scene.scale.on(Phaser.Scale.Events.RESIZE, resized);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.events.off(Phaser.Scenes.Events.PRE_RENDER, sort);
    scene.scale.off(Phaser.Scale.Events.RESIZE, resized);
    views.delete(scene);
  });
}
