import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { budgetStop, LEDGER_HEAD } from '../tools/art/ledger.ts';
import { clearColour, flattenHighlights, patchRegion } from '../tools/art/patch.ts';

describe('ledger', () => {
  const row = (batch: string, result = 'x.png', usd = 0.0504) => `| 2026-12-16 10:00 | ${batch} | gemini-nano-banana-3 | 2K | id | ${result} | ${usd} |\n`;
  it('a batch spends up to its budget and no further', () => {
    const log = LEDGER_HEAD + row('fixes').repeat(3);
    expect(budgetStop(log, 'fixes', 0.0504, 0.2016)).toBeUndefined();
    expect(budgetStop(log, 'fixes', 0.0504, 0.2)).toMatch(/^Budget stop:/);
  });
  it('other batches do not count', () => expect(budgetStop(LEDGER_HEAD + row('test').repeat(10), 'fixes', 0.0504, 0.06)).toBeUndefined());
  it('errors cost nothing, but five stop the batch', () => {
    const errs = (n: number) => LEDGER_HEAD + row('fixes', 'ERROR 500: x', 0).repeat(n);
    expect(budgetStop(errs(4), 'fixes', 0.0504, 0.06)).toBeUndefined();
    expect(budgetStop(errs(5), 'fixes', 0.0504, 0.06)).toMatch(/^Budget stop:/);
  });
});

describe('patch', () => {
  const dir = mkdtempSync(join(tmpdir(), 'art-'));
  const [orig, edit, green, src, out] = ['orig.png', 'edit.png', 'green.png', 'src.png', 'out.png'].map((f) => join(dir, f));
  const solid = (w: number, h: number, c: { r: number; g: number; b: number }) => sharp({ create: { width: w, height: h, channels: 3, background: c } });
  const px = async (f: string, x: number, y: number, ch = 3) => [...(await sharp(f).extract({ left: x, top: y, width: 1, height: 1 }).raw().toBuffer())].slice(0, ch);
  beforeAll(async () => {
    await solid(40, 20, { r: 255, g: 0, b: 0 }).png().toFile(orig);
    const block = await solid(20, 20, { r: 0, g: 0, b: 255 }).png().toBuffer();
    await solid(80, 40, { r: 255, g: 0, b: 0 }).composite([{ input: block, left: 20, top: 10 }]).png().toFile(edit);
    await solid(80, 40, { r: 0, g: 255, b: 0 }).png().toFile(green);
    const dark = await solid(2, 2, { r: 32, g: 32, b: 32 }).png().toBuffer();
    await sharp({ create: { width: 20, height: 20, channels: 4, background: { r: 239, g: 230, b: 208, alpha: 1 } } }).composite([{ input: dark, left: 2, top: 2 }]).png().toFile(src);
  });
  it('keeps every pixel outside the region and takes the region from the edit', async () => {
    const r = await patchRegion(orig, edit, { x: 10, y: 5, w: 10, h: 10 }, out);
    expect(r.outside).toBeLessThan(0.5);
    expect(r.inside).toBeGreaterThan(100);
    expect([await px(out, 0, 0), await px(out, 39, 19), await px(out, 15, 10)]).toEqual([[255, 0, 0], [255, 0, 0], [0, 0, 255]]);
  });
  it('a shifted edit fails the outside check', async () => expect((await patchRegion(orig, green, { x: 10, y: 5, w: 10, h: 10 }, out)).outside).toBeGreaterThanOrEqual(3));
  it('rejects a region outside the picture', async () => await expect(patchRegion(orig, edit, { x: 35, y: 0, w: 10, h: 10 }, out)).rejects.toThrow(/outside the picture/));
  it('clears only near-cream pixels inside the boxes', async () => {
    expect(await clearColour(src, out, [{ x: 0, y: 0, w: 10, h: 20 }], [239, 230, 208])).toBe(196);
    expect([(await px(out, 5, 5, 4))[3], (await px(out, 2, 2, 4))[3], (await px(out, 15, 5, 4))[3]]).toEqual([0, 255, 255]);
  });
  it('flattens highlights inside the boxes only, and keeps alpha', async () => {
    // 10x10 black, half transparent; white 2x2 glints at (2,2) and (7,7); the box covers only the first
    const raw = Buffer.alloc(10 * 10 * 4);
    for (let i = 0; i < 100; i++) raw[i * 4 + 3] = 128;
    for (const [gx, gy] of [[2, 2], [7, 7]]) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) raw.fill(255, ((gy + dy) * 10 + gx + dx) * 4, ((gy + dy) * 10 + gx + dx) * 4 + 3);
    const [glints, flat] = [join(dir, 'glints.png'), join(dir, 'flat.png')];
    await sharp(raw, { raw: { width: 10, height: 10, channels: 4 } }).png().toFile(glints);
    expect(await flattenHighlights(glints, flat, [{ x: 0, y: 0, w: 5, h: 5 }], 60)).toBe(4);
    expect([await px(flat, 2, 2, 4), await px(flat, 7, 7, 4), await px(flat, 0, 0, 4)]).toEqual([[60, 60, 60, 128], [255, 255, 255, 128], [0, 0, 0, 128]]);
  });
});
