// Library: the walk grid (content/public/walkgrid/A06.json) and the doors. What stands where follows docs/story/rooms/A06.md; measured on assets/images/room/A06.png.
import type { WalkGrid } from '../../shared/walkgrid.ts';
import type { Room } from '../movement.ts';
import grid from '../../../content/public/walkgrid/A06.json' with { type: 'json' };

export const A06_WALK: Room = {
  grid: grid as unknown as WalkGrid,
  doors: [{ to: 'A01', x: 1022, y: 375, w: 120, h: 195 }], // the door to the hall in the far wall (x 1040 to 1125), padded to a finger's width
};
