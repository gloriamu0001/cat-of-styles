// The background music against a running dev server: silent on the title and through the intro, fading in once play
// starts, dipping under a voice and back, off and on again from Settings' Music switch.
// Run: npx vite --port 5192 --strictPort, then node tests/e2e/music.ts [base URL] [--phone]
import { chromium, type Page } from 'playwright';

const args = process.argv.slice(2);
const PHONE = args.includes('--phone');
const BASE = args.find((a) => a.startsWith('http')) ?? 'http://localhost:5192/';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const problems: string[] = [];
const check = (ok: unknown, what: string) => { console.log(ok ? 'ok  ' : 'FAIL', what); if (!ok) problems.push(what); };

const browser = process.env.PW_CHROMIUM ? await chromium.launch({ executablePath: process.env.PW_CHROMIUM })
  : await chromium.launch({ channel: 'chrome' });
const context = await browser.newContext(PHONE ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1920, height: 1080 } });
await context.addInitScript(() => localStorage.setItem('cat-of-styles:lang', 'en'));
const page = await context.newPage();
page.on('pageerror', (e) => problems.push(e.message));
page.on('requestfailed', (r) => { if (r.url().includes('music')) problems.push(`request failed: ${r.url()} (${r.failure()?.errorText})`); });
const musicRequests: string[] = [];
page.on('request', (r) => { if (r.url().includes('music-reverie')) musicRequests.push(r.url()); });
await page.goto(BASE);
await page.waitForFunction(() => (window as any).__game?.scene.getScene('Title')?.sys.isActive(), undefined, { timeout: 60_000 });
await sleep(1500);
const music = (p: Page) => p.evaluate(() => (window as any).__music());
const scene = (p: Page, k: string) => p.evaluate((key) => !!(window as any).__game.scene.getScene(key)?.sys.isActive(), k);

async function tap(x: number, y: number) {
  const box = (await page.locator('canvas').boundingBox())!;
  const g = await page.evaluate(() => { const s = (window as any).__game.scale.gameSize; return { w: s.width as number, h: s.height as number }; });
  await page.mouse.click(box.x + ((x + (g.w - 1920) / 2) * box.width) / g.w, box.y + ((y + (g.h - 1080) / 2) * box.height) / g.h);
}

let m = await music(page);
check(m.paused && m.level === 0, `title: no music (${JSON.stringify(m)})`);
await tap(960, 640); // New game
await page.waitForFunction(() => (window as any).__game.scene.getScene('Opening')?.sys.isActive(), undefined, { timeout: 30_000 });
await sleep(Number(process.env.WAIT_INTRO ?? 3000));
m = await music(page);
check(m.paused || m.level < 0.01, `intro: no music (${JSON.stringify(m)})`);
check(musicRequests.length === 0, `intro: the music file is not fetched yet (${musicRequests.length} requests)`);
// Skip the intro: the Opening's own skip.
await page.keyboard.press('Enter');
await page.waitForFunction(() => (window as any).__game.scene.getScene('Room')?.sys.isActive(), undefined, { timeout: 60_000 });
await sleep(6000);
m = await music(page);
check(!m.paused && m.time > 1 && Math.abs(m.level - 0.22) < 0.02, `play: music on at 0.22 (${JSON.stringify(m)})`);
const undo = await page.evaluateHandle(() => (window as any).__musicDuck());
await sleep(1000);
m = await music(page);
check(Math.abs(m.level - 0.06) < 0.01, `voice: dips to 0.06 (${JSON.stringify(m)})`);
await page.evaluate((u: any) => u(), undo);
await sleep(3000);
m = await music(page);
check(Math.abs(m.level - 0.22) < 0.02, `after voice: back to 0.22 (${JSON.stringify(m)})`);
// Settings' Music switch, by its own words: off, then on.
await page.evaluate(() => localStorage.setItem('cat-of-styles:music', '0'));
await page.evaluate((on) => (window as any).__musicSwitched(on), false);
await sleep(2000);
m = await music(page);
check(m.paused && m.level < 0.01, `switched off: paused (${JSON.stringify(m)})`);
await page.evaluate(() => localStorage.setItem('cat-of-styles:music', '1'));
await page.evaluate((on) => (window as any).__musicSwitched(on), true);
await sleep(5000);
m = await music(page);
check(!m.paused && Math.abs(m.level - 0.22) < 0.02, `switched on: back (${JSON.stringify(m)})`);
await browser.close();
if (problems.length) { console.log(problems.join('\n')); process.exit(1); }
console.log('music: all good');
