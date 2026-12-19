// Hall, stairs and gallery: the walk grid (content/public/walkgrid/A01.json) and the doors, measured on assets/images/room/A01.png (regen 2026-12-16; 1920 by 1080).
// Which door is which: stray-mystery/docs/minimal/regen/src/data.py through the A01-main camera (stray-mystery/tools/grey-shot.py project).
import type { WalkGrid } from '../../shared/walkgrid.ts';
import type { Room } from '../movement.ts';
import grid from '../../../content/public/walkgrid/A01.json' with { type: 'json' };

export const A01_WALK: Room = {
  grid: grid as unknown as WalkGrid,
  // The right-hand door in the right wall is the cloakroom: it opens nowhere.
  doors: [
    { to: 'A04', x: 200, y: 315, w: 120, h: 330 }, // the boudoir door, far left (east wall)
    { to: 'A05', x: 1550, y: 330, w: 120, h: 300 }, // drawing-room door, right of the telephone alcove
    { to: 'A02', x: 790, y: 345, w: 335, h: 300 }, // the central flight
    { to: 'A02', key: 'A02-right', x: 1060, y: 110, w: 300, h: 230, tag: { x: 1270, y: 300 } }, // the right upper flight, to the west gallery and Emily's door
    { to: 'A09', x: 560, y: 110, w: 300, h: 230 }, // the left upper flight, to the east gallery and the left-wing passage
    // No painted door (2B.3): a tag at the edge. The library and kitchen-passage doors are out of frame, the front door behind the camera.
    { to: 'A03', x: 870, y: 200, w: 180, h: 130, tag: { x: 960, y: 345 } }, // up the stairs to the gallery and the back passage
    { to: 'A06', x: 0, y: 560, w: 200, h: 120 },
    { to: 'A07', x: 1720, y: 560, w: 200, h: 120 },
    { to: 'A08', x: 300, y: 950, w: 240, h: 120 },
  ],
};
