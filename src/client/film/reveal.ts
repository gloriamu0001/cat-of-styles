// The reveal film (Gloria, 18 Dec 2026): Poirot tells the crime as a story in four parts, like a storybook, one painted
// page per moment, built like the intro. Page S1 is the reveal's people in the dusk drawing room (their cut-outs laid on it);
// S2 to S23 are the storybook pages (content/secret/media/story-S*.webp, copied to reveal/ by tools/reveal.ts).
// The film halts before each new part on its title with a Continue button (revealStops).
// Pure data and one factory, so the game and the director page can serve the files their own way.
import type { Cue } from '../../shared/content.ts';
import type { FilmSpec } from './film.ts';
import type { Shot } from './shots.ts';
import durations from './reveal-durations.json';
import people from './reveal-people.json';

const page = (n: number) => `reveal/story-S${n}.webp`;
/** The title screen's Styles at night (approved art), for the night Emily died. */
const HOUSE = 'images/film/house-night.png';
/**
 * A storybook page, whole, with a slow push toward what matters: a person's head and upper body, or the object the line is
 * about, set in the middle of the frame (Gloria, 18 Dec). Points are picture px of the 1920 by 1080 page, read off each page.
 */
const leaf = (n: number, x = 960, y = 540, z = 1.07): Shot => ({ plate: page(n), to: [960, 540, 1.0], push: [x, y, z] });

/*
 * The July 1917 calendar on page S21, drawn in code (the picture holds no numbers): a week a row, Sunday first,
 * 1 July a Sunday. The grid's cells, in the page's own px: 7 columns from x 655 at 87 px, 5 rows from y 240 at 83.4 px.
 */
const COL = 87, ROW = 83.4, X0 = 655.5, Y0 = 240;
const cell = (d: number) => [X0 + COL * ((d - 1) % 7), Y0 + ROW * Math.floor((d - 1) / 7)] as const;
const mid = (d: number) => [cell(d)[0] + COL / 2, cell(d)[1] + ROW / 2] as const;
const INK = '#3a2c22', RED = '#8a2a2a';
/** Part of the page itself, always shown: not a .draw (those start hidden and fade in on a beat). */
const fixed = (x: string) => x.replace(/class="draw" data-draw="([^"]+)" style="/, 'class="fixed" data-fixed="$1" style="position:absolute;pointer-events:none;');
const svg = (draw: string, body: string) =>
  `<svg class="draw" data-draw="${draw}" style="left:0;top:0" width="1920" height="1080" viewBox="0 0 1920 1080">${body}</svg>`;
const DATES = fixed(svg('dates', Array.from({ length: 31 }, (_, i) => {
  const [x, y] = cell(i + 1);
  return `<text x="${x + 9}" y="${y + 24}" font-family="Georgia,serif" font-size="20" fill="${INK}" opacity=".85">${i + 1}</text>`;
}).join('') + `<text x="${X0 + 3.5 * COL}" y="${Y0 - 40}" text-anchor="middle" font-family="Georgia,serif" font-size="34" letter-spacing="4" fill="${INK}">JULY 1917</text>`
  + ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => `<text x="${X0 + COL * i + COL / 2}" y="${Y0 - 8}" text-anchor="middle" font-family="Georgia,serif" font-size="16" fill="${INK}" opacity=".7">${d}</text>`).join('')));
/** The whole calendar in view, still. */
const CAL: [number, number, number] = [960, 450, 1.6];
/** The fifth ringed: the new bottle came. */
const RING5 = svg('ring5', `<ellipse cx="${mid(5)[0]}" cy="${mid(5)[1]}" rx="36" ry="32" fill="none" stroke="${INK}" stroke-width="3.2" stroke-dasharray="2 0"/>`);
/** A dose a night, ticked off: the 5th to the 15th, eleven doses. */
const DOSES = svg('doses', Array.from({ length: 11 }, (_, i) => {
  const [x, y] = mid(5 + i);
  return `<path d="M${x + 14} ${y + 4} l8 9 l15 -20" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" opacity=".8"/>`;
}).join(''));
/** Monday the sixteenth crossed: the twelfth dose, nearly all the strychnine. */
const CROSS16 = svg('cross16', (() => {
  const [x, y] = mid(16);
  return `<path d="M${x - 28} ${y - 26} L${x + 28} ${y + 26} M${x + 28} ${y - 26} L${x - 28} ${y + 26}" stroke="${RED}" stroke-width="6" stroke-linecap="round"/>`;
})());


/* The shots, by the line that starts them; a line with no entry keeps the shot before it, so the camera holds. */
export const REVEAL_SHOTS: Record<string, Shot> = {
  // Part 1, a love story: everyone in the drawing room, a slow push to Poirot; then the tale, page by page.
  'end-S1a': { plate: 'room', to: [900, 600, 1.15], push: [998, 590, 1.6] },
  'end-S1b': leaf(2, 965, 430, 1.5),
  'end-S1c': leaf(3, 1200, 600, 1.6),
  'end-S1d': leaf(4, 860, 540, 1.3),
  // Part 2, the money and the letter.
  'end-R20': { plate: page(5), to: [960, 540, 1.0] }, // held still, so the next line's move is the only one
  'end-S2b': { plate: page(5), to: [960, 540, 1.0], push: [705, 340, 1.6] }, // one slow glide in on Alfred, head and shoulders in the middle; 1.6 keeps it sharp
  'end-R16': leaf(6, 1090, 430, 1.4),
  'end-R17': { plate: page(6), to: [1100, 310, 1.6] }, // close on her, the whole head in frame
  // That night: Styles in the dark, a slow push to her window (Gloria, 18 Dec: no zoom out, no dimming).
  'end-S2e': { plate: HOUSE, to: [960, 470, 1.0], push: [913, 390, 1.6] }, // no window animation (Gloria, 22:50)
  // Part 3, the plan. The poison, set two weeks early.
  // S7 is the approved page of Evie at the bottle, as it was (Gloria, 22:30); the words are on S8's book itself.
  'end-R13': leaf(7, 640, 400, 1.5),
  'end-R13b': leaf(7, 640, 400, 1.5),
  'end-R5': { plate: page(8), to: [960, 540, 1.0], push: [960, 470, 1.15] }, // both pages and the E.H. label stay in view
  // S21: the calendar holds still with every date on it; only the marks come, as Poirot speaks (Gloria, 18 Dec).
  'end-X2': { plate: page(21), to: [960, 540, 1.0], beats: [{ at: 0.8, to: CAL, ms: 3200 }, { at: 4.4, draw: 'ring5', ms: 400 }] }, // the whole page first, then in on the calendar, then still
  'end-R9': { plate: page(21), to: CAL, beats: [{ at: 1.2, draw: 'doses', ms: 400 }, { at: 5.2, draw: 'cross16', ms: 400 }] },
  'end-R12': leaf(20, 1120, 500, 1.5),
  // Alfred's part: look guilty, walk free.
  'end-R34': leaf(22, 600, 714, 1.6), // S22 cropped past its pale painted edge (Gloria, 22:53)
  'end-R10': leaf(23, 700, 330, 1.6),
  'end-R10b': leaf(23, 700, 330, 1.6),
  'end-X4': { plate: page(9), to: [960, 540, 1.0], beats: [{ at: 2.0, to: [936, 720, 1.6], ms: 4600 }] }, // the shop doorway: Evie, dressed as him
  'end-R33': { plate: page(10), to: [960, 540, 1.0], beats: [{ at: 3.0, to: [1330, 640, 1.6], ms: 4200 }] }, // then the five who saw him
  'end-R33b': { plate: page(10), to: [960, 540, 1.0], beats: [{ at: 3.0, to: [1330, 640, 1.6], ms: 4200 }] },
  // One day late.
  'end-S3j': leaf(19, 1060, 420, 1.4),
  'end-S3k': { plate: page(11), to: [960, 540, 1.0], push: [440, 430, 1.6], fx: 'dim' }, // her reading-lamp goes out
  // Covering their tracks.
  'end-R31': leaf(12, 940, 450, 1.5),
  'end-R31b': leaf(12, 940, 450, 1.5),
  'end-R14': leaf(13, 740, 740, 1.4),
  'end-R14b': leaf(13, 740, 740, 1.4),
  'end-R15c': leaf(18, 730, 540, 1.4),
  'end-R15': { plate: page(18), to: [690, 530, 1.6] }, // close on the two letters
  'end-R32': { plate: page(18), to: [705, 550, 1.6] }, // close on her glove
  // Part 4, the innocents: the room again, then each one's page.
  'end-S4a': { plate: 'room', to: [900, 600, 1.15], push: [880, 520, 1.25] },
  'end-R21': leaf(14, 790, 470, 1.4),
  'end-R24': leaf(15, 790, 440, 1.5),
  'end-R25': leaf(16, 1220, 640, 1.6),
  'end-R25b': leaf(16, 1220, 640, 1.6),
  'end-R26': leaf(17, 1000, 420, 1.4),
  'end-R26b': leaf(17, 1000, 420, 1.4),
  // The close: back to everyone in the drawing room, wide, a slow drift in on them all (Gloria, 18 Dec).
  'end-S4z': { plate: 'room', to: [900, 600, 1.15], push: [930, 600, 1.3] },
};

/** `stops`: revealStops(script, cues) from src/shared/reveal.ts, the parts' titles by the film line they come before. */
export function revealSpec(io: { url(file: string): string; exists(file: string): boolean }, stops: Record<number, string> = {}): FilmSpec {
  return {
    shots: REVEAL_SHOTS, draw: { [page(21)]: { dates: DATES, ring5: RING5, doses: DOSES, cross16: CROSS16 } }, people, enter: {},
    lead: { 'end-S1a': 2.5 }, durations, stops,
    music: { file: 'sounds/intro-satie.mp3', full: 0.55, under: 0.2 },
    plateFile: (name) => (name === 'room' ? 'images/film/intro-drawing-room-dusk.png' : name),
    personFile: (who) => `images/film/reveal-${who}.png`, // S1's cut-outs, posed for the room (Gloria, 18 Dec)
    voiceFile: (cue: Cue) => (cue.id ? `reveal/${cue.id.split('/').pop()}.mp3` : undefined),
    exists: io.exists, url: io.url,
  };
}
