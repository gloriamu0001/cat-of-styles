// Emily's bedroom: the walk grid (content/public/walkgrid/A02.json) and the doors, measured on assets/images/room/A02.png (regen 2026-12-16; 1920 by 1080).
import type { WalkGrid } from '../../shared/walkgrid.ts';
import type { Room } from '../movement.ts';
import grid from '../../../content/public/walkgrid/A02.json' with { type: 'json' };

export const A02_WALK: Room = {
  grid: grid as unknown as WalkGrid,
  // Cynthia's door (E08) is bolted, and the open doorway at the right (E18) leads to Alfred's room, part of this area.
  doors: [{ to: 'A01', x: 0, y: 180, w: 120, h: 510 }], // the passage door is behind the camera, at the left edge: the strip left of the window
};
