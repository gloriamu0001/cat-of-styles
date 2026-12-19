// Boudoir: the walk grid (content/public/walkgrid/A04.json) and the doors. What stands where follows docs/story/rooms/A04.md; measured on assets/images/room/A04.png.
import type { WalkGrid } from '../../shared/walkgrid.ts';
import type { Room } from '../movement.ts';
import grid from '../../../content/public/walkgrid/A04.json' with { type: 'json' };

export const A04_WALK: Room = {
  grid: grid as unknown as WalkGrid,
  doors: [
    { to: 'A08', x: 1660, y: 80, w: 230, h: 690 }, // the open French window, to the garden
    { to: 'A01', x: 300, y: 950, w: 240, h: 120 }, // the hall door is behind the camera: a tag at the front edge (2B.3)
  ],
};
