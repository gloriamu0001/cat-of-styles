// Keyboard play in a room (review fix S16, 2026-12-18): Tab and Shift+Tab move through the room's people, the things
// the cat can use, the sniff spots, the door tags (ui/DoorTag.ts) and the cat itself (the meow), with the menu; Enter or
// Space acts as a click would; Esc closes what is open (each window, card and list has its own). The focused thing has
// a gilt ring drawn round it in the room, at its board width whatever the zoom.
import type * as Phaser from 'phaser';
import { focusable } from '../ui/focus.ts';
import { hex, PALETTE } from '../ui/styles.ts';
import { viewOf } from './camera.ts';

type Box = { x: number; y: number; w: number; h: number };
type Obj = Phaser.GameObjects.GameObject & { getBounds?: () => Phaser.Geom.Rectangle };

/**
 * Makes `obj` (a zone, a figure, the cat) a Tab stop of the room: `act` runs on Enter or Space, unless the room is busy.
 * `box` gives the ring's box in room pixels (default: the object's bounds). The stop goes with the object.
 */
export function keyTarget(scene: Phaser.Scene & { busy?: boolean }, obj: Obj, act: () => void, box?: () => Box): void {
  let ring: Phaser.GameObjects.Graphics | undefined;
  const bounds = (): Box => {
    if (box) return box();
    const b = obj.getBounds?.();
    return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : { x: 0, y: 0, w: 0, h: 0 };
  };
  const show = (on: boolean) => {
    ring?.destroy();
    ring = undefined;
    if (!on || !obj.active) return;
    const b = bounds(), k = 1 / viewOf(scene).zoom, m = 6 * k;
    ring = scene.add.graphics().lineStyle(3 * k, hex(PALETTE.giltLight), 1).strokeRoundedRect(b.x - m, b.y - m, b.w + 2 * m, b.h + 2 * m, 10 * k)
      .setDepth(0.99).setName('key-ring');
  };
  const off = focusable({ obj, ring: show, act: () => { if (!scene.busy) act(); } });
  obj.once('destroy', () => { off(); ring?.destroy(); });
}
