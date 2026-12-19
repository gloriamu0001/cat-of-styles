import type { Point } from './rooms.ts';

// Where each person stands. Owner: lane C. Measured on the room pictures of 2026-12-16 (1920 by 1080); when a room
// picture is redrawn with the same camera, re-measure here only. Feet on the floor line (y 880 in every room). Each
// figure's box stays clear of door zones, hotspots, Poirot and the others (tests/people.test.ts), so a click never lands on the wrong one.
/** Area id → character id → feet point. */
export const STANDS: Record<string, Record<string, Point>> = {
  // Hall: John between the fireplace and the grandfather clock, Evie in front of the fireplace: off the central flight.
  A01: { john: { x: 640, y: 880 }, evie: { x: 440, y: 880 } },
  // Boudoir: Alfred between Emily's desk and the roll-top desk, clear of the French window.
  A04: { alfred: { x: 1200, y: 880 } },
  // Drawing-room: Cynthia by the near armchair, Alfred by the sofa: clear of the open window and the coffee cups (E26).
  A05: { cynthia: { x: 400, y: 880 }, alfred: { x: 690, y: 880 } },
  // Library: Lawrence by the left-wall bookcases, clear of the tall one (E28); Bauerstein right of the fireplace.
  A06: { lawrence: { x: 480, y: 880 }, bauerstein: { x: 1650, y: 880 } },
  // Kitchen: the cook by the range, Dorcas by the kitchen table, left of the back door.
  A07: { cook: { x: 250, y: 880 }, dorcas: { x: 1000, y: 880 } },
  // Garden: Mary at the bench's left end, Evie by the water butt, Manning against the shed's side wall, left of its door (E33).
  A08: { mary: { x: 125, y: 880 }, evie: { x: 1310, y: 880 }, manning: { x: 1472, y: 880 } },
};
