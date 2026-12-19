// Palette check for art: how far an image strays from the Global Constraints palette.
// Usage: node tools/palette-check.ts <image.png> [...more]
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

/** The Global Constraints palette the art was painted to (the interface has its own, in src/client/ui/styles.ts). */
const PALETTE = {
  wallDark: '#17302f', wallLight: '#244341', gold: '#c9a45c', cream: '#efe6d0', carpet: '#6b2a32',
  moonDark: '#2f4c5e', moonLight: '#b9cfdc', candle: '#f6cf8e', cat: '#d9822b', catStripe: '#b5651a',
};

/** A pixel counts as on palette when it is within this CIE76 distance of a palette colour.
 *  Tuned on the approved mockup: its darker wood and shadow shades sit up to about this far from the palette. */
export const PIXEL_TOLERANCE = 24;
/** An image passes when at most this share of its pixels (in percent) is off palette. */
export const MAX_OFF_PCT = 8;
/** The second rule: at least this share of pixels must sit close (within ANCHOR_TOLERANCE) to the
 *  signature colours, wall green, cream or gold. It fails white, greys, pastels and black-and-white,
 *  which stay inside PIXEL_TOLERANCE of some palette colour. Approved mockup: 69%. */
export const ANCHOR_TOLERANCE = 10;
export const MIN_ANCHOR_PCT = 25;

type Lab = [number, number, number];

function toLab(r: number, g: number, b: number): Lab {
  const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

const lab = (h: string) => toLab(...([1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Lab));
const TARGETS = Object.values(PALETTE).map(lab);
const ANCHORS = [PALETTE.wallDark, PALETTE.wallLight, PALETTE.cream, PALETTE.gold].map(lab);
const dist = (p: Lab, t: Lab) => Math.hypot(p[0] - t[0], p[1] - t[1], p[2] - t[2]);

export interface PaletteResult { maxDeltaE: number; offPalettePct: number; anchorPct: number }

export async function paletteDistance(png: Buffer): Promise<PaletteResult> {
  // shortcut: measures a 480-pixel-wide copy for speed; fine detail under 4 px is averaged away. Use full size if a small off-palette detail matters.
  // Cut-outs are measured on cream, the plain background the prompts ask for.
  const { data, info } = await sharp(png).flatten({ background: PALETTE.cream }).resize({ width: 480, withoutEnlargement: true }).raw().toBuffer({ resolveWithObject: true });
  let maxDeltaE = 0;
  let off = 0;
  let anchor = 0;
  const n = info.width * info.height;
  for (let i = 0; i < n * 3; i += 3) {
    const p = toLab(data[i], data[i + 1], data[i + 2]);
    let d = Infinity;
    for (const t of TARGETS) d = Math.min(d, dist(p, t));
    if (ANCHORS.some((t) => dist(p, t) <= ANCHOR_TOLERANCE)) anchor++;
    if (d > PIXEL_TOLERANCE) off++;
    if (d > maxDeltaE) maxDeltaE = d;
  }
  const pct = (k: number) => Math.round((k / n) * 1000) / 10;
  return { maxDeltaE: Math.round(maxDeltaE * 10) / 10, offPalettePct: pct(off), anchorPct: pct(anchor) };
}

/** The brief's rule (offPalettePct <= 8), plus the anchor rule beside it. */
// advisory only (ruling R24): reports, never gates or triggers regeneration
export const accept = (r: PaletteResult) => r.offPalettePct <= MAX_OFF_PCT && r.anchorPct >= MIN_ANCHOR_PCT;

if (import.meta.main) {
  for (const file of process.argv.slice(2)) {
    const r = await paletteDistance(readFileSync(file));
    console.log(`${accept(r) ? 'PASS' : 'FAIL'}  off palette ${r.offPalettePct}%  anchor colours ${r.anchorPct}%  max deltaE ${r.maxDeltaE}  ${file}`);
  }
}
