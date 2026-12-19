// Kitchen and servants' hall: the walk grid (content/public/walkgrid/A07.json) and the doors. What stands where follows docs/story/rooms/A07.md; measured on assets/images/room/A07.png.
import type { WalkGrid } from '../../shared/walkgrid.ts';
import type { Room } from '../movement.ts';
import grid from '../../../content/public/walkgrid/A07.json' with { type: 'json' };

export const A07_WALK: Room = {
  grid: grid as unknown as WalkGrid,
  doors: [
    { to: 'A08', x: 1092, y: 370, w: 120, h: 202 }, // the open back door (x 1110 to 1195), padded to a finger's width; left of the shelf (E31)
    { to: 'A01', x: 1680, y: 220, w: 180, h: 615 }, // the door to the kitchen passage, right of Poirot's spot
    { to: 'A09', x: 40, y: 950, w: 240, h: 120 }, // the servants' stairs are not in the picture: a tag at the front edge (2B.3)
  ],
};
