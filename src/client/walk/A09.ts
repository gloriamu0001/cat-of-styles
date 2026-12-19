// Left-wing passage: the walk grid (content/public/walkgrid/A09.json) and the doors, measured on the regenerated picture (assets/images/room/A09.png, camera A09-main,
// 2026-12-16; 1920 by 1080), checked against stray-mystery/tools/grey-shot.py projections.
import type { WalkGrid } from '../../shared/walkgrid.ts';
import type { Room } from '../movement.ts';
import grid from '../../../content/public/walkgrid/A09.json' with { type: 'json' };

export const A09_WALK: Room = {
  grid: grid as unknown as WalkGrid,
  // stray-mystery/docs/art/layout-plan.md D10 and stray-mystery/docs/minimal/regen/src/data.py A09: from the gallery end, Mary's door, John's, then Lawrence's (not an exit); the baize door opposite
  // Mary's leads to the servants' stairs.
  doors: [
    { to: 'A10', x: 445, y: 160, w: 150, h: 640 }, // Mary's door, nearest on the left
    { to: 'A10', key: 'A10-john', x: 750, y: 350, w: 120, h: 295 }, // John's door (x 795 to 820), further along; a finger wide, so it reaches Lawrence's narrow door
    { to: 'A07', x: 1630, y: 165, w: 250, h: 635 }, // the green baize swing door, nearest on the right
    { to: 'A01', x: 1320, y: 950, w: 240, h: 120 }, // the gallery end is behind the camera: a tag at the front edge (2B.3)
  ],
};
