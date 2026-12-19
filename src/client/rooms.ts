// Where things are in each room, from docs/story/rooms/*.md. Pixels on the 1920 by 1080 stage; boxes are top-left x, y, width, height.
import type { Condition, PublicContent } from '../shared/content.ts';

/** A changing object: its own picture, fitted into its box (bottom centre). The last entry whose `when` holds is drawn; file '' draws nothing (the room picture shows that state). */
export interface Picture { when?: Condition; file: string; x: number; y: number; w: number; h: number }
/** under: a patch drawn in every state, below the state picture (placements.json `under`). */
export interface Hotspot { item: string; x: number; y: number; w: number; h: number; label?: string; pictures?: Picture[]; under?: Picture }
export interface Point { x: number; y: number }
/** door: where Poirot stands when he is in the room. spots: floor places for the cat. Both are bottom centres, clear of every hotspot. */
export interface Layout { background: string; door: Point; spots: Point[]; hotspots: Hotspot[] }
export type RoomLayout = Record<string, Layout>;
export interface Box { x: number; y: number; w: number; h: number }

/** The boxes the generated cat and Poirot pictures are fitted into. */
export const FIGURES = { cat: { w: 113, h: 110 }, poirot: { w: 250, h: 420 } }; // the cat near life size (Gloria, 2026-12-15): half the walk frame
export const figureBox = (at: Point, size: { w: number; h: number }): Box => ({ x: at.x - size.w / 2, y: at.y - size.h, w: size.w, h: size.h });
/**
 * Screen px per cm of a person whose feet are at `footY`. Every room camera is the same (stray-mystery/tools/grey-shot.py, layout
 * plan 2.1): eye 150 cm above the floor, level, horizon at y 450. So at the floor line (y 880) 1 cm is 2.87 px.
 */
export const pxPerCm = (footY: number): number => (footY - 450) / 150;
/**
 * The x origin of a talking picture that puts its body where the standing picture's is (D9): the talking files are wider,
 * with the extra width on one side. Measured as the mean column of opaque pixels in the lower half (tests/people.test.ts).
 */
export const TALK_ORIGIN_X: Record<string, number> = {
  alfred: 0.6154, bauerstein: 0.6141, cook: 0.5915, cynthia: 0.6142, dorcas: 0.6155, evie: 0.6176,
  john: 0.6462, lawrence: 0.6126, manning: 0.4904, mary: 0.6202, poirot: 0.6027,
};
/** The scale of a figure file (5 px per cm) with its feet at `footY`; the same for every file, so a texture swap keeps it. */
export const figureScale = (footY: number): number => pxPerCm(footY) / 5;
/** The drawn size of a figure file with its feet at `footY`. */
export const figureSize = (file: { w: number; h: number }, footY: number) => {
  const s = figureScale(footY);
  return { w: file.w * s, h: file.h * s };
};

/** The cat's floor spot nearest the hotspot it last used; the first spot when it has used none here. */
export function catSpot(l: Layout, item?: string): Point {
  const h = l.hotspots.find((x) => x.item === item);
  if (!h) return l.spots[0];
  const d = (p: Point) => Math.hypot(p.x - (h.x + h.w / 2), p.y - (h.y + h.h / 2));
  return l.spots.reduce((a, b) => (d(b) < d(a) ? b : a));
}

export const ROOMS: RoomLayout = {
  A01: {
    background: 'images/room/A01.png',
    // A01: measured on assets/images/room/A01.png (regen 2026-12-16).
    door: { x: 1460, y: 880 }, // left of the drawing-room door, right of the telephone alcove: covers neither
    spots: [{ x: 600, y: 880 }, { x: 900, y: 880 }, { x: 1720, y: 880 }],
    hotspots: [{ item: 'E01', x: 1130, y: 465, w: 100, h: 80, label: 'Hall table and post tray' }], // the table right of the stair foot, x 1140 to 1222, its top at y 502; the tray on it
  },
  A02: {
    background: 'images/room/A02.png',
    // A02: measured on assets/images/room/A02.png (regen 2026-12-16); pictures are the placement patches
    // (docs/art/placements.json, A02-main), drawn at their own x, y, w, h.
    door: { x: 205, y: 880 }, // by the left window, right of the passage-door strip (x 0 to 120), left of E05 (x 290)
    spots: [{ x: 620, y: 880 }, { x: 900, y: 880 }, { x: 1160, y: 880 }], // the open carpet; none in front of the spilled things or the doorway
    hotspots: [
      {
        item: 'E05', label: 'The carpet by the window', x: 290, y: 600, w: 215, h: 205, under: { file: 'images/object/A02-main-E05-floor.png', x: 347, y: 742, w: 153, h: 60 }, pictures: [ // the stain and shards; the table over them
          { file: 'images/object/A02-main-E05-table.png', x: 294, y: 602, w: 210, h: 196 },
        ],
      },
      {
        item: 'E07', label: 'The writing-table', x: 485, y: 505, w: 210, h: 65, pictures: [ // the top, x 485 to 693 at y 558; the case on it
          { file: 'images/object/A02-main-E07-key.png', x: 578, y: 538, w: 86, h: 30 },
          { when: { flag: 'PO3' }, file: 'images/object/A02-main-E07-sealed.png', x: 579, y: 539, w: 84, h: 28 },
          { when: { flag: 'EV2' }, file: 'images/object/A02-main-E07-forced.png', x: 578, y: 539, w: 85, h: 28 },
        ],
      },
      { item: 'E09', label: 'The carpet by the writing-table', x: 510, y: 668, w: 175, h: 60 }, // in front of its legs (foot y 668), left of the hearthrug
      {
        item: 'E16', label: 'The mantelpiece', x: 740, y: 430, w: 220, h: 62, pictures: [ // the shelf, x 740 to 952 at y 483
          { file: 'images/object/A02-main-E16-untidy.png', x: 763, y: 447, w: 182, h: 42 },
          { when: { flag: 'PO2' }, file: 'images/object/A02-main-E16-row.png', x: 764, y: 445, w: 181, h: 44 },
          { when: { flag: 'EV2' }, file: 'images/object/A02-main-E16-crooked.png', x: 761, y: 445, w: 188, h: 44 },
          { when: { found: 'E17' }, file: 'images/object/A02-main-E16-gone.png', x: 764, y: 447, w: 147, h: 41 }, // the right vase knocked down
        ],
      },
      { item: 'E17', label: 'The hearth', x: 706, y: 655, w: 245, h: 70, pictures: [{ when: { found: 'E17' }, file: 'images/object/A02-main-E17-scatter.png', x: 707, y: 660, w: 234, h: 60 }] }, // the slab and the hearthrug; bare until the knock
      { item: 'E08', label: 'The connecting door', x: 980, y: 345, w: 145, h: 315 }, // Cynthia's door in the far wall, x 975 to 1130
      { item: 'E14', label: 'The wash-stand', x: 1185, y: 478, w: 145, h: 72 }, // the marble top (y 552), jug, basin and bottle
      { item: 'E13', label: 'The wash-stand drawer', x: 1190, y: 550, w: 170, h: 60, pictures: [{ when: { found: 'E13' }, file: 'images/object/A02-main-E13-open.png', x: 1209, y: 557, w: 151, h: 40 }] }, // shut: the room picture
      { item: 'E11', label: 'The chest of drawers', x: 1335, y: 430, w: 160, h: 70 }, // its top (y 480) and the cocoa tray on it
      {
        item: 'E15', label: 'The fallen bedside table', x: 1290, y: 668, w: 315, h: 210, pictures: [ // the table on its side and the things spilled from it
          { file: 'images/object/A02-main-E15-keys.png', x: 1305, y: 765, w: 33, h: 18 },
          { when: { flag: 'PO3' }, file: '', x: 1305, y: 765, w: 33, h: 18 }, // Poirot picks the keys up (PO3)
        ],
      },
      { item: 'E18', label: 'The splintered door', x: 1730, y: 285, w: 190, h: 500 }, // Alfred's room beyond; its door is thrown back out of frame
    ],
  },
  // A03 to A10: measured on assets/images/room/<area>.png (regen 2026-12-16), boxes from docs/art/placements.json.
  A03: {
    background: 'images/room/A03.png',
    door: { x: 375, y: 900 }, // right of the passage door, in front of the dressing-table: covers no door
    spots: [{ x: 620, y: 880 }, { x: 1700, y: 880 }, { x: 990, y: 880 }], // none in front of the connecting door (x 735 to 930) or the bed (x 1050 to 1578)
    hotspots: [{ item: 'E20', label: 'The bed', x: 1050, y: 540, w: 530, h: 320 }], // headboard (y 525) to the blanket's hem (y 860), x 1050 to 1578
  },
  A04: {
    background: 'images/room/A04.png',
    door: { x: 560, y: 880 }, // right of the armchair, left of the desk: covers no hotspot and no door
    spots: [{ x: 800, y: 880 }, { x: 1200, y: 880 }, { x: 1450, y: 880 }], // on the carpet, below the desk and the roll-top
    hotspots: [
      { item: 'E23', label: 'The desk top', x: 752, y: 572, w: 343, h: 60 }, // the blotter on the green leather top (y 573 to 587), in front of the flap
      {
        item: 'E24', label: "Emily's desk", x: 805, y: 512, w: 245, h: 60, pictures: [ // the locked flap on the back of the desk top (811 to 1043, y 544 to 573); the room picture shows it shut
          { when: { found: 'E24' }, file: 'images/object/A04-main-E24-open.png', x: 798, y: 539, w: 256, h: 56 },
        ],
      },
      {
        item: 'E25', label: 'The roll-top desk', x: 1304, y: 506, w: 269, h: 218, pictures: [ // in the back-right corner; the room picture shows it shut
          { when: { found: 'E25' }, file: 'images/object/A04-main-E25-open.png', x: 1304, y: 501, w: 262, h: 98 },
        ],
      },
    ],
  },
  A05: {
    background: 'images/room/A05.png',
    door: { x: 1690, y: 900 }, // right of the side table, feet on the floor: the left wall has the south windows
    spots: [{ x: 600, y: 880 }, { x: 950, y: 880 }, { x: 1300, y: 880 }],
    hotspots: [
      // One box over the four cups the room picture shows: two on the small table by the window, one on the tray, one on the mantelpiece.
      { item: 'E26', label: "Last night's coffee", x: 1010, y: 465, w: 375, h: 85 },
    ],
  },
  A06: {
    background: 'images/room/A06.png',
    door: { x: 230, y: 880 }, // in front of the left bookcases, left of Lawrence (480): covers no hotspot and no door
    spots: [{ x: 600, y: 880 }, { x: 1000, y: 880 }, { x: 1580, y: 880 }],
    hotspots: [
      { item: 'E29', label: 'The high shelf', x: 740, y: 262, w: 115, h: 60 }, // the top book row of the tall bookcase in the back-left corner (745 to 850)
      {
        item: 'E28', label: 'The low shelf', x: 750, y: 520, w: 60, h: 76, pictures: [ // its lowest row, and the bare boards in front where it lands
          { file: 'images/object/A06-main-E28-slot.png', x: 773, y: 525, w: 19, h: 39 },
          { when: { found: 'E28' }, file: 'images/object/A06-main-E28-floor.png', x: 755, y: 574, w: 46, h: 20 }, // knocked off: open on the boards
        ],
      },
      { item: 'E27', label: 'The brass vase', x: 1402, y: 625, w: 103, h: 145, pictures: [{ file: 'images/object/A06-main-E27-vase.png', x: 1411, y: 625, w: 94, h: 145 }] }, // on the floor by the fireplace, right of the hearth stone
    ],
  },
  A07: {
    background: 'images/room/A07.png',
    door: { x: 1540, y: 900 }, // in front of the tall cupboard, just left of the door to the kitchen passage: covers no door
    spots: [{ x: 600, y: 880 }, { x: 800, y: 880 }, { x: 1000, y: 880 }], // the floor under the scrubbed table is behind its front legs
    hotspots: [
      {
        item: 'E30', label: 'The bell board and the dresser', x: 705, y: 315, w: 200, h: 215, pictures: [ // the bells (y 318 to 368) down to the dresser drawers (y 505 to 521)
          { when: { found: 'E30' }, file: 'images/object/A07-main-E30-open.png', x: 762, y: 501, w: 75, h: 29 }, // the middle drawer pulled out; the room picture shows it shut
        ],
      },
      { item: 'E31', label: 'The shelf by the back door', x: 1215, y: 455, w: 75, h: 60 }, // the room picture shows the book on the shelf board (x 1220 to 1286, y 487)
    ],
  },
  // A08 to A10: measured on the regenerated pictures (assets/images/room/A08.png to A10.png, 2026-12-16).
  A08: {
    background: 'images/room/A08.png',
    door: { x: 938, y: 880 }, // on the lawn between the bench and the kitchen back door
    spots: [{ x: 1250, y: 880 }, { x: 1480, y: 880 }, { x: 100, y: 880 }], // by the water butt, by the shed, left of the bench
    hotspots: [
      { item: 'E32', label: 'The bench under the window', x: 205, y: 595, w: 545, h: 305 }, // the bench, from its back to its legs on the lawn
      { item: 'E33', label: 'The potting shed', x: 1555, y: 360, w: 265, h: 520 }, // the shed door in its frame and the gap at its foot
    ],
  },
  A09: {
    background: 'images/room/A09.png',
    door: { x: 1200, y: 880 }, // on the boards right of the runner: between John's door and the little table
    spots: [{ x: 1480, y: 880 }, { x: 1000, y: 880 }, { x: 700, y: 880 }], // the first by the little table, where the cat woke
    hotspots: [
      { item: 'E34', label: 'The little table by the swing door', x: 1430, y: 630, w: 195, h: 60 }, // its top, left of the baize door
      { item: 'E35', label: 'The brass-studded chest', x: 915, y: 505, w: 90, h: 60 }, // under the end window, at the far end; the room picture shows it
    ],
  },
  A10: {
    background: 'images/room/A10.png',
    door: { x: 1265, y: 880 }, // between the start tips (x 741 to 1179) and Mary's door zone (from x 1360)
    spots: [{ x: 440, y: 880 }, { x: 1450, y: 880 }, { x: 960, y: 880 }], // the carpet; the first, left of the drawer, is clear of the start tips
    hotspots: [
      {
        item: 'E36', label: 'Your bed', x: 547, y: 710, w: 210, h: 95, pictures: [ // the chest's bottom drawer (placements.json A10-main E36)
          { file: 'images/object/A10-main-E36-crack.png', x: 547, y: 715, w: 203, h: 102 }, // open its usual crack
          { when: { flag: 'EV1' }, file: '', x: 547, y: 715, w: 203, h: 102 }, // "A drawer pushed shut.": the room picture shows it shut
          { when: { flag: 'E36:planted' }, file: 'images/object/A10-main-E36-crack.png', x: 547, y: 715, w: 203, h: 102 }, // the cat squeezed in again
        ],
      },
      { item: 'E37', label: 'The top of the wardrobe', x: 40, y: 250, w: 285, h: 75 },
      { item: 'E38', label: 'The jacket on the chair', x: 10, y: 580, w: 150, h: 190 }, // over the back of John's chair; the room picture shows it
      { item: 'E39', label: 'The land-work things', x: 1615, y: 660, w: 200, h: 130 }, // breeches on Mary's chair, boots beside it; the room picture shows them
      { item: 'E41', label: 'The smock', x: 1660, y: 548, w: 110, h: 112 }, // over the chair back
    ],
  },
};

/**
 * The room's layout. Every area has one in ROOMS (tests/assets.test.ts); an unknown area gets a placeholder
 * picture and its items in labelled boxes in rows, so the game still runs.
 */
export function layoutFor(pub: PublicContent, area: string): Layout {
  return ROOMS[area] ?? {
    background: `images/room/${area}.png`,
    door: { x: 200, y: 880 },
    spots: [{ x: 420, y: 880 }],
    hotspots: pub.evidence.filter((e) => e.area === area).map((e, i) => ({
      item: e.id, x: 520 + (i % 3) * 440, y: 180 + Math.floor(i / 3) * 240, w: 360, h: 200, label: e.name, // clear of Poirot and the cat at the left
    })),
  };
}

/**
 * Posts each action in turn and merges the replies: the last state, with everything added and announced (one click runs
 * every use of an item, plan 2.8). Stops at the first refusal; undefined when the first one fails.
 */
export async function postAll<A, R extends { added: string[]; events: string[] }>(list: A[], post: (a: A) => Promise<R>): Promise<R | undefined> {
  let out: R | undefined;
  const added: string[] = [];
  const events: string[] = [];
  for (const a of list) {
    const r = await post(a).catch(() => undefined);
    if (!r) break;
    out = r;
    added.push(...r.added);
    events.push(...r.events);
  }
  return out && { ...out, added, events };
}
