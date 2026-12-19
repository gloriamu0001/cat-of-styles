// Garden: the walk grid (content/public/walkgrid/A08.json) and the doors. What stands where follows docs/story/rooms/A08.md; measured on the regenerated picture
// (assets/images/room/A08.png, camera A08-main, 2026-12-16), checked against stray-mystery/tools/grey-shot.py projections.
import type { WalkGrid } from '../../shared/walkgrid.ts';
import type { Room } from '../movement.ts';
import grid from '../../../content/public/walkgrid/A08.json' with { type: 'json' };

export const A08_WALK: Room = {
  grid: grid as unknown as WalkGrid,
  doors: [
    { to: 'A04', x: 490, y: 305, w: 210, h: 280 }, // the boudoir's open French window with both leaves, above the bench back
    { to: 'A07', x: 1063, y: 340, w: 120, h: 240 }, // the kitchen back door, left of the water butt
    // The hall's front door and the drawing-room window are out of the picture: tags at the front edge (2B.3).
    { to: 'A01', x: 300, y: 950, w: 240, h: 120 },
    { to: 'A05', x: 1400, y: 950, w: 240, h: 120 },
  ],
};
