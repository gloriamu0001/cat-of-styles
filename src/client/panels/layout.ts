// Screen boxes of the menu bar and the panels, in the 1920 by 1080 design. Pure data, so tests check them.
import type { Box } from '../rooms.ts';

export type HudButton = 'notebook' | 'map' | 'suspects' | 'hint' | 'reveal' | 'settings';
export const HUD_ORDER: HudButton[] = ['notebook', 'map', 'suspects', 'hint', 'reveal', 'settings'];

/**
 * What the menu may cover, top right: the open strip (about 870 px wide in English, longer in Dutch) and the folded pill
 * inside it. No hotspot reaches into it (tests/hud.test.ts).
 */
export const HUD_BAR: Box = { x: 900, y: 6, w: 1010, h: 100 };

/** Every panel, sheet and card starts this low: below the menu, so it covers none of it. */
export const BELOW_BAR = 200;
/** The panels' and the evidence card's Close (×): below the bar and its labels, right of the sheet. */
export const CLOSE: Box = { x: 1770, y: BELOW_BAR, w: 120, h: 120 };
/** The room's name plate, top left of centre (clear of the cat on the A10 wardrobe). */
export const PLATE: Box = { x: 250, y: 16, w: 610, h: 90 };
/** The plate's padding above and below its name, and the most a 44 px line of it is tall (Georgia measures about 50). */
export const PLATE_PAD = 16;
export const PLATE_LINE = 56;
/** The notebook, Suspects and Settings sheets. */
export const SHEET: Box = { x: 40, y: BELOW_BAR, w: 1700, h: 860 };
/** The evidence card: close-up on the left, name, smells and text on the right; above the cat's bubble at the bottom. */
export const CARD: Box = { x: 260, y: BELOW_BAR, w: 1400, h: 660 };
