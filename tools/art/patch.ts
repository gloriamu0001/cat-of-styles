// Region patcher: paste only the fixed region of a model edit back onto the original, and measure that nothing else changed.
// Usage:
//   node tools/art/patch.ts patch --original <f> --edited <f> --region x,y,w,h --out <f> [--no-check]
//   node tools/art/patch.ts clear --in <f> --out <f> --box x,y,w,h [--box ...] --rgb r,g,b [--tol 20]
//   node tools/art/patch.ts flatten --in <f> --out <f> --box x,y,w,h [--box ...] [--cap 60]
import { parseArgs } from 'node:util';
import sharp from 'sharp';

export type Box = { x: number; y: number; w: number; h: number };

/** Writes `out` = original with the resized edit inside `region`; returns the mean RGB difference (0-255) outside and inside it. */
export async function patchRegion(original: string, edited: string, region: Box, out: string): Promise<{ outside: number; inside: number }> {
  const { width: W, height: H } = await sharp(original).metadata();
  const { x, y, w, h } = region;
  if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > W || y + h > H) throw new Error(`region ${x},${y},${w},${h} is outside the picture (${W}x${H})`);
  // mks2013: little ringing, so the region's edge does not bleed into the outside measure.
  const resized = await sharp(edited).resize(W, H, { fit: 'fill', kernel: 'mks2013' }).removeAlpha().png().toBuffer();
  const [a, b] = await Promise.all([sharp(original).removeAlpha().raw().toBuffer(), sharp(resized).raw().toBuffer()]);
  let sumIn = 0, sumOut = 0;
  for (let i = 0; i < W * H; i++) {
    const px = i % W, py = (i / W) | 0;
    const d = Math.abs(a[i * 3] - b[i * 3]) + Math.abs(a[i * 3 + 1] - b[i * 3 + 1]) + Math.abs(a[i * 3 + 2] - b[i * 3 + 2]);
    if (px >= x && px < x + w && py >= y && py < y + h) sumIn += d; else sumOut += d;
  }
  const nIn = w * h, nOut = W * H - nIn;
  const piece = await sharp(resized).extract({ left: x, top: y, width: w, height: h }).png().toBuffer();
  await sharp(original).composite([{ input: piece, left: x, top: y }]).toFile(out);
  return { outside: nOut ? sumOut / nOut / 3 : 0, inside: sumIn / nIn / 3 };
}

/** Inside each box, sets alpha 0 on pixels whose R, G and B are each within `tol` of `rgb`. Returns the count cleared. */
export async function clearColour(src: string, out: string, boxes: Box[], rgb: [number, number, number], tol = 20): Promise<number> {
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let n = 0;
  for (const { x, y, w, h } of boxes)
    for (let py = Math.max(0, y); py < Math.min(info.height, y + h); py++)
      for (let px = Math.max(0, x); px < Math.min(info.width, x + w); px++) {
        const i = (py * info.width + px) * 4;
        if (data[i + 3] && [0, 1, 2].every((c) => Math.abs(data[i + c] - rgb[c]) <= tol)) { data[i + 3] = 0; n++; }
      }
  await sharp(data, { raw: info }).png().toFile(out);
  return n;
}

/** Inside each box, caps R, G and B at `cap`, so glints on dark leather go flat. Alpha is kept. Returns the count changed. */
export async function flattenHighlights(src: string, out: string, boxes: Box[], cap = 60): Promise<number> {
  const { data, info } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let n = 0;
  for (const { x, y, w, h } of boxes)
    for (let py = Math.max(0, y); py < Math.min(info.height, y + h); py++)
      for (let px = Math.max(0, x); px < Math.min(info.width, x + w); px++) {
        const i = (py * info.width + px) * 4;
        if (data[i] > cap || data[i + 1] > cap || data[i + 2] > cap) {
          for (const c of [0, 1, 2]) data[i + c] = Math.min(data[i + c], cap);
          n++;
        }
      }
  await sharp(data, { raw: info }).png().toFile(out);
  return n;
}

const nums = (s: string) => s.split(',').map(Number);
const box = (s: string): Box => { const [x, y, w, h] = nums(s); return { x, y, w, h }; };

if (import.meta.main) {
  const [cmd, ...rest] = process.argv.slice(2);
  const { values: v } = parseArgs({
    args: rest,
    options: {
      original: { type: 'string' }, edited: { type: 'string' }, region: { type: 'string' }, out: { type: 'string' }, 'no-check': { type: 'boolean', default: false },
      in: { type: 'string' }, box: { type: 'string', multiple: true, default: [] }, rgb: { type: 'string' }, tol: { type: 'string', default: '20' }, cap: { type: 'string', default: '60' },
    },
  });
  if (cmd === 'patch' && v.original && v.edited && v.region && v.out) {
    const r = await patchRegion(v.original, v.edited, box(v.region), v.out);
    console.log(`outside ${r.outside.toFixed(1)}/255, inside ${r.inside.toFixed(1)}/255`);
    if (r.outside >= 3 && !v['no-check']) { console.error(`outside change ${r.outside.toFixed(1)}/255 is 3 or more: do not install`); process.exit(1); }
  } else if (cmd === 'clear' && v.in && v.out && v.box!.length && v.rgb) {
    const n = await clearColour(v.in, v.out, v.box!.map(box), nums(v.rgb) as [number, number, number], Number(v.tol));
    console.log(`cleared ${n} pixels`);
  } else if (cmd === 'flatten' && v.in && v.out && v.box!.length) {
    console.log(`flattened ${await flattenHighlights(v.in, v.out, v.box!.map(box), Number(v.cap))} pixels`);
  } else {
    console.error('usage: patch --original f --edited f --region x,y,w,h --out f [--no-check] | clear --in f --out f --box x,y,w,h [--box ...] --rgb r,g,b [--tol 20] | flatten --in f --out f --box x,y,w,h [--box ...] [--cap 60]');
    process.exit(2);
  }
}
