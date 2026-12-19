// Cavendish rooms: the walk grid (content/public/walkgrid/A10.json) and the doors. What stands where follows docs/story/rooms/A10.md; measured on the regenerated picture
// (assets/images/room/A10.png, camera A10-main, 2026-12-16), checked against stray-mystery/tools/grey-shot.py projections.
import type { WalkGrid } from '../../shared/walkgrid.ts';
import type { Room } from '../movement.ts';
import grid from '../../../content/public/walkgrid/A10.json' with { type: 'json' };

export const A10_WALK: Room = {
  grid: grid as unknown as WalkGrid,
  // The open dressing-room door in the middle is inside the area, not an exit.
  doors: [
    { to: 'A09', key: 'A09-john', x: 360, y: 310, w: 178, h: 440 }, // John's door, on the back wall left of the chest
    { to: 'A09', x: 1360, y: 310, w: 180, h: 440 }, // Mary's door, on the back wall right of the dressing-room
  ],
};
