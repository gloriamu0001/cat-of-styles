// Step 2B.2 review page on a running dev server: every frame of the toward and away walk sheets, and the cat walking
// away, toward and side on in two rooms at 1920 by 1080 and 844 by 390. Checks that each walk plays its own sheet.
// Run: npx vite --port 5193 --strictPort, then node tests/e2e/catwalk.ts [base URL]. Output: docs/reviews/stage-5/cat-walk/.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';
import type { GameState } from '../../src/shared/content.ts';
import { newGame } from '../../src/shared/engine.ts';
import { loadContent } from '../../src/shared/validate.ts';
import type { Sheet } from '../../src/client/cat/sheet.ts';

const BASE = process.argv[2] ?? 'http://localhost:5193/';
const OUT = 'docs/reviews/stage-5/cat-walk';
const ANIM = 'assets/images/character/crumpet-anim/anim.json';
const { pub } = loadContent();
type Pt = { x: number; y: number };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const problems: string[] = [];
mkdirSync(OUT, { recursive: true });

// The contact sheets: every frame in order, on dark and on light, so a green edge or a jump at the loop shows.
const states: Record<string, Sheet> = JSON.parse(readFileSync(ANIM, 'utf8')).states;
for (const name of ['walk', 'toward', 'away']) {
  const s = states[name], src = `assets/${s.file}`, { width } = await sharp(src).metadata(), cols = Math.floor(width! / s.w);
  const per = 9, pad = 8, rows = Math.ceil(s.frames / per);
  for (const [bg, tag] of [[{ r: 52, g: 44, b: 40 }, 'dark'], [{ r: 236, g: 228, b: 212 }, 'light']] as const) {
    const frames = await Promise.all(Array.from({ length: s.frames }, (_, n) =>
      sharp(src).extract({ left: (n % cols) * s.w, top: Math.floor(n / cols) * s.h, width: s.w, height: s.h }).png().toBuffer()));
    await sharp({ create: { width: per * (s.w + pad) + pad, height: rows * (s.h + pad) + pad, channels: 4, background: { ...bg, alpha: 1 } } })
      .composite(frames.map((input, n) => ({ input, left: pad + (n % per) * (s.w + pad), top: pad + Math.floor(n / per) * (s.h + pad) })))
      .webp({ quality: 90 }).toFile(`${OUT}/sheet-${name}-${tag}.webp`);
  }
}

const browser = process.env.PW_CHROMIUM ? await chromium.launch({ executablePath: process.env.PW_CHROMIUM }) : await chromium.launch({ channel: 'chrome' });

async function open(area: string, size: [number, number]): Promise<Page> {
  const s: GameState = { ...newGame(pub, 0, { sessionMinutes: 60 }), area };
  const save = JSON.stringify({ ...s, actStartedAt: Object.fromEntries(Object.keys(s.actStartedAt).map((k) => [k, Date.now()])) });
  const phone = size[1] < 500;
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
  await context.addInitScript((save) => {
    localStorage.setItem('cat-of-styles:save:v1', save);
    localStorage.setItem('cat-of-styles:firstuse', JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps']));
  }, save);
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${area} ${size}: ${e.message}`));
  await page.goto(BASE);
  for (let i = 0; i < 120; i++) { // Continue on the title, until the room runs
    const at = await page.evaluate(() => {
      const g = (window as any).__game, s = g?.scene.getScene('Title');
      if (g?.scene.getScene('Room')?.sys.isActive()) return 'room';
      const c = s?.sys.isActive() && s.children.list.find((o: any) => o.type === 'Container' && o.list?.some((t: any) => t.text === 'Continue'));
      if (!c) return undefined;
      const r = g.canvas.getBoundingClientRect(), k = r.width / g.scale.gameSize.width;
      return { x: r.x + (c.x + (g.scale.gameSize.width - 1920) / 2) * k, y: r.y + (c.y + (g.scale.gameSize.height - 1080) / 2) * k };
    });
    if (at === 'room') break;
    if (at) await page.mouse.click(at.x, at.y);
    await sleep(500);
  }
  await still(page);
  await sleep(900);
  return page;
}
const still = (page: Page) => page.waitForFunction(() => {
  const r = (window as any).__game?.scene.getScene('Room');
  return r?.sys.isActive() && r.puppet?.container?.active && !r.busy && !r.puppet.drive.moving && r.puppet.drive.air === undefined;
}, undefined, { timeout: 60_000, polling: 'raf' });
/** The cat, and the part of the room on screen. */
const look = (page: Page) => page.evaluate(() => {
  const r = (window as any).__game.scene.getScene('Room'), c = r.puppet.container, v = r.cameras.main.worldView;
  return { x: c.x, y: c.y, scale: Math.abs(c.scaleY), view: { x: v.x, y: v.y, w: v.width, h: v.height } };
});
const roomToCss = (page: Page, p: Pt) => page.evaluate((p) => {
  const g = (window as any).__game, cam = g.scene.getScene('Room').cameras.main, c = g.canvas.getBoundingClientRect(), k = c.width / g.scale.gameSize.width;
  return { x: c.x + (p.x - cam.worldView.x) * cam.zoom * k, y: c.y + (p.y - cam.worldView.y) * cam.zoom * k };
}, p);

/** Clicks the floor at `to`, waits until the cat walks with `heading`, and shoots it mid-walk. */
async function walkShot(page: Page, name: string, to: Pt, heading: string): Promise<string> {
  const p = await roomToCss(page, to);
  await page.mouse.click(p.x, p.y);
  const seen = await page.waitForFunction((h) => {
    const c = (window as any).__game.scene.getScene('Room').puppet;
    return c.drive.moving && c.heading === h && c.img.texture.key.endsWith(`/${h}.png`);
  }, heading, { timeout: 8_000, polling: 'raf' }).then(() => true, () => false);
  if (!seen) problems.push(`${name}: the cat never walked with the ${heading} sheet`);
  await sleep(220);
  const at = await look(page);
  await sharp(await page.screenshot()).webp({ quality: 82 }).toFile(`${OUT}/${name}.webp`);
  console.log(`${name}: ${seen ? heading : 'NOT ' + heading} at ${Math.round(at.x)},${Math.round(at.y)}, scale ${at.scale.toFixed(3)}`);
  await still(page);
  await page.keyboard.press('Escape'); // a card the floor click may have opened
  await sleep(500);
  return `${name}: ${heading} at room point ${Math.round(at.x)},${Math.round(at.y)}`;
}

const rows: { file: string; line: string }[] = [];
const ROOMS: { area: string; x: number; back: number; front: number; side: number }[] = [ // a clear column of floor in each room
  { area: 'A01', x: 1300, back: 700, front: 1030, side: 1750 },
  { area: 'A07', x: 650, back: 640, front: 1030, side: 1300 },
];
try {
  for (const size of [[1920, 1080], [844, 390]] as [number, number][]) {
    for (const r of ROOMS) {
      const page = await open(r.area, size);
      const { view } = await look(page);
      const inView = (p: Pt) => ({ x: Math.min(Math.max(p.x, view.x + 60), view.x + view.w - 60), y: Math.min(Math.max(p.y, view.y + 60), view.y + view.h - 20) });
      const tag = `${r.area}-${size[0]}`;
      const first = await roomToCss(page, inView({ x: r.x, y: r.front })); // to the foot of the column first
      await page.mouse.click(first.x, first.y);
      await sleep(300);
      await still(page);
      await page.keyboard.press('Escape');
      await sleep(400);
      rows.push({ file: `${tag}-away`, line: await walkShot(page, `${tag}-away`, inView({ x: r.x, y: r.back }), 'away') });
      rows.push({ file: `${tag}-toward`, line: await walkShot(page, `${tag}-toward`, inView({ x: r.x, y: r.front }), 'toward') });
      rows.push({ file: `${tag}-side`, line: await walkShot(page, `${tag}-side`, inView({ x: r.side, y: r.front }), 'walk') });
      await page.context().close();
    }
  }
  writeFileSync(`${OUT}/index.html`, `<!doctype html><meta charset="utf-8"><title>2B.2: the cat walking toward and away</title>
<style>body{font:18px/1.5 Georgia,serif;max-width:1480px;margin:2rem auto;padding:0 1rem;color:#222}img{max-width:100%;border:1px solid #999}h2{margin:2rem 0 .3rem}p{margin:.2rem 0 .6rem}.two{display:grid;grid-template-columns:1fr 1fr;gap:1rem}</style>
<h1>2B.2: the cat walking toward and away from the camera</h1>
<p>Rule: a step at least twice as far down the screen as across plays the toward walk, twice as far up plays the away walk; anything flatter, diagonals too, keeps the side walk. The cat no longer bobs: the bob only stood in for these clips. Standing still and every action still show the side view.</p>
<h2>Every frame of the sheets</h2>
<p>Toward: ${states.toward.frames} frames, ${states.toward.w} × ${states.toward.h}. Away: ${states.away.frames} frames, ${states.away.w} × ${states.away.h}. The side walk (${states.walk.frames} frames) for comparison. Each row reads left to right; the last frame runs back into the first. The ear tips stand as high above the ground line as in the side walk, so the cat keeps its size.</p>
${['toward', 'away', 'walk'].map((n) => `<h3>${n === 'walk' ? 'side walk' : n}</h3><div class="two"><img src="sheet-${n}-dark.webp" alt="${n} on dark"><img src="sheet-${n}-light.webp" alt="${n} on light"></div>`).join('\n')}
<h2>In the rooms</h2>
<p>Each shot is taken mid-walk: first up the room (away), then back down (toward), then across the front of the room (the side walk, to compare size; the shots are not at the same depth, so the side cat stands nearer and looks larger).</p>
${rows.map((r) => `<h3>${r.file}</h3><p>${r.line}</p><img src="${r.file}.webp" alt="${r.file}">`).join('\n')}
`);
} finally {
  await browser.close();
}
console.log(problems.length ? `catwalk: ${problems.length} problems\n${problems.join('\n')}` : 'catwalk: ok');
process.exit(problems.length ? 1 : 0);
