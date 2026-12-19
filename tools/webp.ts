// Converts the PNG pictures under assets/images to WebP (quality 80, alpha kept). Build output: the .webp files are git-ignored.
// Pictures drawn well below their file size are made smaller on the way (SIZES): the PNG source stays as it is, and every
// drawing scales by the picture's own width, so only the bytes and the graphics memory change (speed plan, fix 1).
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

export const WEBP_DIRS = ['room', 'evidence', 'object', 'portrait', 'figure', 'film', 'event', 'character', 'map', 'intro'] as const;

/** The largest box each folder's WebP needs, at the 1920 by 1080 page: a close-up is drawn about 640 px wide on its card,
 * the map about 1540 px wide, a portrait at most about 300 px tall. A picture already inside its box keeps its size. */
export const SIZES: Partial<Record<(typeof WEBP_DIRS)[number], { width: number; height: number }>> = {
  evidence: { width: 960, height: 720 },
  map: { width: 1920, height: 1080 },
  portrait: { width: 640, height: 640 },
};
/** Changes when SIZES does, so the next build writes the sized folders again. */
const RULES = JSON.stringify(SIZES);
const RULES_FILE = '.webp-rules';
/** In a tree that holds the WebP pictures and no PNG sources (the public repository). */
export const WEBP_ONLY = '.webp-only';

const walk = (dir: string): string[] =>
  existsSync(dir) ? readdirSync(dir, { recursive: true, encoding: 'utf8' }).map((f) => join(dir, f)) : [];

/** Writes `<name>.webp` beside each PNG that has none or an older one; removes each WebP whose PNG is gone. Returns the paths it wrote. */
export async function toWebp(root = 'assets/images'): Promise<string[]> {
  // The public repository ships the WebP files only, with this marker: there is nothing to make, and no WebP may go.
  if (existsSync(join(root, WEBP_ONLY))) return [];
  const written: string[] = [];
  const marker = join(root, RULES_FILE);
  const fresh = existsSync(marker) && readFileSync(marker, 'utf8') === RULES; // false: the sized folders are written again
  for (const dir of WEBP_DIRS) {
    const size = SIZES[dir];
    for (const f of walk(join(root, dir))) {
      if (f.endsWith('.webp') && !existsSync(f.replace(/\.webp$/, '.png'))) rmSync(f);
      if (!f.endsWith('.png')) continue;
      const out = f.replace(/\.png$/, '.webp');
      if (existsSync(out) && statSync(out).mtimeMs >= statSync(f).mtimeMs && (fresh || !size)) continue;
      const img = sharp(f);
      await (size ? img.resize({ ...size, fit: 'inside', withoutEnlargement: true }) : img).webp({ quality: 80, alphaQuality: 100 }).toFile(out);
      written.push(out);
    }
  }
  if (existsSync(root)) writeFileSync(marker, RULES);
  return written;
}

/** Deletes each PNG under `dir` that has a WebP of the same name beside it. Returns how many. */
export function pruneDist(dir: string): number {
  let n = 0;
  for (const f of walk(dir)) {
    if (f.endsWith('.png') && existsSync(f.replace(/\.png$/, '.webp'))) { rmSync(f); n++; }
  }
  return n;
}

if (import.meta.main) console.log(`webp: ${(await toWebp()).length} written`);
