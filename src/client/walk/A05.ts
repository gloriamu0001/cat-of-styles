// Drawing-room: the walk grid (content/public/walkgrid/A05.json) and the doors. What stands where follows docs/story/rooms/A05.md; measured on assets/images/room/A05.png.
import type { WalkGrid } from '../../shared/walkgrid.ts';
import type { Room } from '../movement.ts';
import grid from '../../../content/public/walkgrid/A05.json' with { type: 'json' };

export const A05_WALK: Room = {
  grid: grid as unknown as WalkGrid,
  doors: [
    { to: 'A08', x: 855, y: 325, w: 130, h: 210 }, // the open long window in the far wall, onto the lawn; it stops at the sofa back (y 535)
    { to: 'A01', x: 300, y: 950, w: 240, h: 120 }, // the hall door is behind the camera: a tag at the front edge (2B.3)
  ],
};
