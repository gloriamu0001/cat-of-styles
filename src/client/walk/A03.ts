// Cynthia's room: the walk grid (content/public/walkgrid/A03.json) and the doors, measured on assets/images/room/A03.png (regen 2026-12-16; 1920 by 1080).
import type { WalkGrid } from '../../shared/walkgrid.ts';
import type { Room } from '../movement.ts';
import grid from '../../../content/public/walkgrid/A03.json' with { type: 'json' };

export const A03_WALK: Room = {
  grid: grid as unknown as WalkGrid,
  // The door in the far wall is the bolted connecting door to Emily's room, not an exit.
  doors: [{ to: 'A01', x: 60, y: 270, w: 170, h: 550 }], // the door to the back passage and the gallery, left of Poirot's spot
};
