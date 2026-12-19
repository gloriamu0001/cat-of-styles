// The first tap after the opening makes the cat walk (stage 8, lane L1 bug). New game, tap through the whole Opening
// with mouse clicks, then one floor click in the first room: the cat must start walking.
// Cause: the room's how-to line started while Room.create held `busy`, so it never took the room, and its invisible shade
// ate every click until its voice ended (firstUse.ts). --seen: every first-use line already used; --seen=room,ability: those.
// Run: npx vite --port 5311 --strictPort, then node tests/e2e/firsttap.ts [base URL] [--seen | --seen=<keys>].
import { chromium, type Page } from 'playwright';

const BASE = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'http://localhost:5311/';
const SEEN = process.argv.includes('--seen');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const HOOK = () => Object.defineProperty(Object.prototype, 'removeCanvas', {
  configurable: true,
  get() { return undefined; },
  set(v) { (window as any).__game = this; Object.defineProperty(this, 'removeCanvas', { value: v, writable: true, configurable: true }); },
});
const browser = process.env.PW_CHROMIUM ? await chromium.launch({ executablePath: process.env.PW_CHROMIUM }) : await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
await context.addInitScript(HOOK);
const ONLY = process.argv.find((a) => a.startsWith('--seen='))?.slice(7).split(',');
await context.addInitScript((seen) => { if (seen) localStorage.setItem('cat-of-styles:firstuse', JSON.stringify(seen)); }, SEEN ? ['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps'] : ONLY ?? null);
const page: Page = await context.newPage();
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(BASE);
const active = (k: string) => page.evaluate((k) => !!(window as any).__game?.scene.getScene(k)?.sys.isActive(), k);
await page.waitForFunction(() => (window as any).__game?.scene.getScene('Title')?.sys.isActive(), undefined, { timeout: 30_000 });
await sleep(1500);
await page.mouse.click(960, 640); // New game (the only button without a save)
await page.waitForFunction(() => (window as any).__game.scene.getScene('Opening')?.sys.isActive(), undefined, { timeout: 30_000 });
let taps = 0;
while (!(await active('Room')) && taps < 400) { await page.mouse.click(960, 540); taps++; await sleep(250); }
const report = () => page.evaluate(() => {
  const g = (window as any).__game, r = g.scene.getScene('Room');
  return { busy: r.busy, moving: !!r.puppet?.drive.moving, cat: r.puppet && { x: Math.round(r.puppet.container.x), y: Math.round(r.puppet.container.y) },
    scenes: g.scene.getScenes(true).map((s: any) => s.sys.settings.key) };
});
// Wait until the room is drawn and free, as a player would see it. The quick steps (stage 8, decision 14) show over the
// first room once: a player clicks through them (one click a step), and the tap after them must still walk the cat.
let stepClicks = 0;
for (let t = 0; t < 600; t++) {
  const v = await page.evaluate(() => { const g = (window as any).__game, r = g.scene.getScene('Room');
    return { free: !!(r?.sys.isActive() && r.puppet && !r.busy), steps: g.scene.getScene('Hud')?.children.list.some((o: any) => o.depth === 1001) }; });
  if (v.free) break;
  if (v.steps) { await page.mouse.click(960, 540); stepClicks++; await sleep(300); continue; }
  await sleep(100);
}
console.log(`quick steps: ${stepClicks} clicks`);
await sleep(300); // a player taps soon after the room appears, while the cat's first how-to line still plays
const before = await report();
console.log(`opening: ${taps} taps; room before the tap`, JSON.stringify(before));
// A floor point well away from the cat, toward the room's middle.
const target = { x: before.cat!.x < 960 ? before.cat!.x + 500 : before.cat!.x - 500, y: Math.min(before.cat!.y, 950) };
const cam = await page.evaluate((p) => { const g = (window as any).__game, cam = g.scene.getScene('Room').cameras.main, c = g.canvas.getBoundingClientRect(), k = c.width / g.scale.gameSize.width;
  return { x: c.x + (p.x - cam.worldView.x) * cam.zoom * k, y: c.y + (p.y - cam.worldView.y) * cam.zoom * k }; }, target);
await page.mouse.click(cam.x, cam.y);
let walked = false;
for (let i = 0; i < 30 && !walked; i++) { await sleep(100); const r = await report(); walked = r.moving || r.cat!.x !== before.cat!.x; }
console.log('after the first tap', JSON.stringify(await report()));
await browser.close();
if (errors.length) console.log('page errors:', errors.join(' | '));
console.log(walked ? 'firsttap: ok' : 'firsttap: the first tap after the opening did not make the cat walk');
process.exit(walked && !errors.length ? 0 : 1);
