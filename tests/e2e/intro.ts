// The intro remake against a running dev server: New game, then the whole intro watched to the end (the film, then the
// live part in the passage), a screenshot of each beat, and its running time; then Skip, once in the film and once in the
// live part, each landing where watching ends (the passage A09, Poirot beside the cat, the quick steps).
// Run: npx vite --port 5191 --strictPort, then node tests/e2e/intro.ts [base URL] [--out docs/reviews/intro-remake-build] [--phone] [--skip-only]
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';
import { loadContent } from '../../src/shared/validate.ts';

const args = process.argv.slice(2);
const at = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
const OUT = at('--out');
const PHONE = args.includes('--phone');
const SKIP_ONLY = args.includes('--skip-only');
const BASE = args.find((a, i) => a.startsWith('http') && args[i - 1] !== '--out') ?? 'http://localhost:5191/';
const { pub } = loadContent();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const problems: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) problems.push(what); };
const STEP1 = pub.cues['step:1'][0].text.replace(/^(Click|Tap) /, '').slice(0, 20); // a phone says Tap, and may wrap the line

const HOOK = () => Object.defineProperty(Object.prototype, 'removeCanvas', {
  configurable: true,
  get() { return undefined; },
  set(v) { (window as any).__game = this; Object.defineProperty(this, 'removeCanvas', { value: v, writable: true, configurable: true }); },
});
const browser = process.env.PW_CHROMIUM ? await chromium.launch({ executablePath: process.env.PW_CHROMIUM, args: ['--autoplay-policy=no-user-gesture-required'] })
  : await chromium.launch({ channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required'] });
const size = PHONE ? { name: 'phone', viewport: { width: 844, height: 390 }, options: { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } }
  : { name: 'desktop', viewport: { width: 1920, height: 1080 }, options: {} };

async function open(): Promise<Page> {
  const context = await browser.newContext({ viewport: size.viewport, ...size.options });
  await context.addInitScript(HOOK);
  await context.addInitScript(() => localStorage.setItem('cat-of-styles:lang', 'en'));
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${size.name}: ${e.message}`));
  await page.goto(BASE);
  await page.waitForFunction(() => (window as any).__game?.scene.getScene('Title')?.sys.isActive(), undefined, { timeout: 60_000 });
  await sleep(1500);
  return page;
}

/** Taps the board point (x, y) of the 1920 by 1080 page, wherever the canvas puts it. */
async function tap(page: Page, x: number, y: number) {
  const box = (await page.locator('canvas').boundingBox())!;
  const g = await page.evaluate(() => { const s = (window as any).__game.scale.gameSize; return { w: s.width as number, h: s.height as number }; });
  await page.mouse.click(box.x + ((x + (g.w - 1920) / 2) * box.width) / g.w, box.y + ((y + (g.h - 1080) / 2) * box.height) / g.h);
}

/** New game (no save yet: the one button at y 640). */
const newGame = async (page: Page) => { await tap(page, 960, 640); await page.waitForFunction(() => (window as any).__game.scene.getScene('Opening')?.sys.isActive(), undefined, { timeout: 30_000 }); };

/** What is on the page now: the film's cue id, or in the Room the live line's text, and whether the quick steps are up. */
const now = (page: Page, step1: string) => page.evaluate((s1) => {
  const g = (window as any).__game;
  const op = g.scene.getScene('Opening');
  if (op?.sys.isActive()) return { where: 'film', id: op.film?.cue?.id ?? op.film?.cue?.kind ?? '' };
  const room = g.scene.getScene('Room');
  if (!room?.sys.isActive()) return { where: 'none', id: '' };
  const texts: string[] = [];
  const walk = (o: any) => { if (o.type === 'Text' && o.visible && o.text) texts.push(o.text); o.list?.forEach(walk); };
  [room, g.scene.getScene('Hud')].forEach((sc: any) => sc?.children.list.forEach(walk)); // the quick steps draw in the Hud
  const p = room.poirot, cat = room.puppet?.container;
  return { where: 'room', id: texts.join(' | '), steps: texts.some((t: string) => t.replace(/\s+/g, ' ').includes(s1)), area: g.registry.get('state')?.area,
    poirot: p?.active ? { x: Math.round(p.x), y: Math.round(p.y), flip: p.flipX } : undefined, cat: cat ? { x: Math.round(cat.x), y: Math.round(cat.y) } : undefined };
}, step1);

const shoot = async (page: Page, name: string) => {
  if (!OUT) return;
  mkdirSync(`${OUT}/${size.name}`, { recursive: true });
  await sharp(await page.screenshot({ timeout: 90_000 })).resize({ width: 960 }).jpeg({ quality: 78 }).toFile(`${OUT}/${size.name}/${name}.jpg`);
};

/** The end state both ways must share: in the Room, Poirot drawn beside the cat and facing it, the quick steps up. */
async function endState(page: Page, how: string) {
  const s = await page.waitForFunction((s1) => {
    const room = (window as any).__game.scene.getScene('Room');
    if (!room?.sys.isActive()) return false;
    const texts: string[] = [];
    const walk = (o: any) => { if (o.type === 'Text' && o.visible && o.text) texts.push(o.text); o.list?.forEach(walk); };
    [room, (window as any).__game.scene.getScene('Hud')].forEach((sc: any) => sc?.children.list.forEach(walk)); // the quick steps draw in the Hud
    const p = room.poirot, cat = room.puppet?.container;
    return texts.some((t) => t.replace(/\s+/g, ' ').includes(s1)) && p?.active && cat ? { area: room.walkArea, px: p.x, flip: p.flipX, cx: cat.x, gap: Math.abs(p.x - cat.x) } : false;
  }, STEP1, { timeout: 120_000 }).catch(async (e) => { console.error(how, JSON.stringify(await now(page, STEP1))); throw e; }).then((h) => h.jsonValue() as Promise<{ area: string; px: number; flip: boolean; cx: number; gap: number }>);
  check(s.area === 'A09', `${how}: ends in ${s.area}, not A09`);
  check(s.gap > 150 && s.gap < 320, `${how}: Poirot ${Math.round(s.gap)} px from the cat`);
  check(s.flip === s.cx > s.px, `${how}: Poirot does not face the cat`);
  return s;
}

const beats: { id: string; t: number; shot?: string }[] = [];
let total = 0;
if (!SKIP_ONLY) {
  const page = await open();
  await newGame(page);
  const t0 = Date.now();
  let last = '';
  for (let n = 0; ; n++) {
    const s = await now(page, STEP1);
    if (s.where === 'room' && s.steps) break;
    // A part's stop waits for Continue, and the film's end for Start playing (19 Dec 2026).
    if (s.where === 'film' && await page.locator('#film .go.on').count()) { await page.locator('#film .go.on').click(); continue; }
    if (s.where === 'film' && await page.locator('#film .ends.on').count()) { await shoot(page, '97-end-choice'); await page.locator('#film .ends.on .go.second').click(); continue; }
    if (Date.now() - t0 > 600_000) { problems.push('the intro did not end in 10 minutes'); break; }
    // In the Room, the live line whose first page is on the page (its first 25 characters).
    const shownTexts = s.where === 'room' ? s.id.split(' | ') : [];
    const cue = s.where === 'film' ? s.id : pub.cues['intro:live'].find((c) => shownTexts.some((x: string) => x.length > 10 && c.text.startsWith(x.slice(0, 40))))?.id ?? '';
    if (cue && cue !== last) {
      last = cue;
      const beat = { id: cue, t: (Date.now() - t0) / 1000, shot: undefined as string | undefined };
      beats.push(beat);
      await sleep(cue === 'title' ? 900 : 1700); // after the camera move has mostly landed
      const name = `${String(beats.length).padStart(2, '0')}-${cue.replace(/^intro\//, '').replace(/\W/g, '_')}`;
      await shoot(page, name);
      beat.shot = name;
      if (cue === 'OP17') { await sleep(9000); await tap(page, 960, 300); } // OP17 waits for the player's tap
      continue;
    }
    await sleep(150);
  }
  total = (Date.now() - t0) / 1000;
  const end = await endState(page, 'watched');
  await shoot(page, '99-end-watched');
  const film = pub.cues['intro:film'].length, live = pub.cues['intro:live'].length;
  check(beats.length >= film + live - 3, `only ${beats.length} of ${film + live} beats seen`);
  console.log(JSON.stringify({ size: size.name, total, beats: beats.length, end }, null, 0));
  await page.context().close();
}

// Skip in the film, and Skip in the live part: the same end state.
for (const when of ['film', 'live'] as const) {
  const page = await open();
  await newGame(page);
  if (when === 'live') {
    // Through the film's stops and its end choice (taps go on), to the live part in the Room.
    for (let n = 0; n < 4000 && !(await page.evaluate(() => (window as any).__game.scene.getScene('Room')?.sys.isActive())); n++) {
      if (await page.locator('#film .ends.on').count()) await page.locator('#film .ends.on .go.second').click();
      else if (await page.locator('#film .go.on').count()) await page.locator('#film .go.on').click();
      else await page.evaluate(() => (window as any).__game.scene.getScene('Opening')?.film?.next()); // a tap on the film only, never one that lands in the Room
      await sleep(150);
    }
  }
  await sleep(when === 'film' ? 4000 : 4500);
  await page.keyboard.press('Enter'); // Skip's key
  const end = await endState(page, `skip in the ${when}`);
  if (when === 'film') await shoot(page, '98-end-skipped');
  console.log(JSON.stringify({ size: size.name, skip: when, end }));
  await page.context().close();
}

if (OUT && !SKIP_ONLY) writeFileSync(`${OUT}/${size.name}/timing.json`, JSON.stringify({ total, beats }, null, 1) + '\n');
await browser.close();
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log('intro ok');
