// Smoke test of the built game under a sub-path (stands in for GitHub Pages), at three screen sizes.
// Run: node tests/e2e/smoke.ts   (set PW_CHROMIUM=<path to a Chromium binary> when Playwright's own download is missing)
import { execFileSync, spawn } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright';

const BASE = 'http://localhost:4173/pages-test/';
/** Design point of "New game" on a first visit (step 5.8) in the 1920x1080 stage. */
const TAP = { x: 960, y: 640 };
const MAX_BYTES = 60_000_000;

execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
const bytes = readdirSync('dist', { recursive: true, encoding: 'utf8' }).reduce((n, f) => n + (statSync(join('dist', f)).isFile() ? statSync(join('dist', f)).size : 0), 0);
const mb = (bytes / 1e6).toFixed(1);
console.log(`dist: ${mb} MB`);
if (bytes >= MAX_BYTES) { console.log(`smoke: dist ${mb} MB is over 60 MB`); process.exit(1); }

const server = spawn('npx', ['vite', 'preview', '--base', '/pages-test/', '--port', '4173', '--strictPort'], { stdio: 'inherit', detached: true });
let browser: Browser | undefined;
let failed = 0;
try {
  for (let i = 0; ; i++) {
    if (await fetch(BASE).then((r) => r.ok, () => false)) break;
    if (i >= 100) throw new Error(`no answer from ${BASE} after 20 s (does vite preview ignore --base?)`);
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });

  const phone = { hasTouch: true, isMobile: true, deviceScaleFactor: 3 };
  const cases = [
    { name: '1920x1080', viewport: { width: 1920, height: 1080 }, touch: false, options: {} },
    { name: '844x390 touch', viewport: { width: 844, height: 390 }, touch: true, options: phone },
    { name: '390x844 portrait', viewport: { width: 390, height: 844 }, touch: true, options: phone },
  ];
  for (const c of cases) {
    const context = await browser.newContext({ viewport: c.viewport, ...c.options });
    const page = await context.newPage();
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') problems.push(`console error: ${m.text()}`); });
    page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()}`));
    page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
    try {
      await page.goto(BASE, { waitUntil: 'networkidle' });
      const portrait = c.viewport.height > c.viewport.width;
      const turn = await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('#turn');
        const hit = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
        return { shown: !!el && getComputedStyle(el).display !== 'none', covers: !!el && !!hit && el.contains(hit), text: document.querySelector('#turn p')?.textContent ?? '' };
      });
      if (portrait) {
        if (!turn.shown || !turn.covers) problems.push('the turn screen does not cover the page');
        if (!turn.text.trim()) problems.push('the turn screen has no text');
      } else {
        if (turn.shown) problems.push('the turn screen shows in landscape');
        const box = await page.locator('canvas').boundingBox();
        if (!box) problems.push('no canvas');
        else {
          // The canvas fills the screen (Scale.EXPAND, step 5.4); the 1920 by 1080 page sits centred inside it.
          if (Math.abs(box.width - c.viewport.width) > 1 || Math.abs(box.height - c.viewport.height) > 1) problems.push(`canvas is ${box.width}x${box.height}, not the viewport`);
          const s = Math.min(box.width / 1920, box.height / 1080);
          const x = box.x + box.width / 2 + (TAP.x - 960) * s, y = box.y + box.height / 2 + (TAP.y - 540) * s;
          const started = page.waitForRequest((r) => /\/(images|clips|voices)\//.test(r.url()), { timeout: 15_000 }).then(() => true, () => false);
          if (c.touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
          if (!(await started)) problems.push('no picture, clip or voice requested within 15 s of the tap');
        }
      }
    } catch (e) {
      problems.push(String(e));
    }
    if (problems.length) { failed++; console.log(`FAIL ${c.name}: ${[...new Set(problems)].join('; ')}`); } else console.log(`ok   ${c.name}`);
    await context.close();
  }
} finally {
  await browser?.close();
  try { process.kill(-server.pid!); } catch { /* already gone */ } // the whole group: npx starts vite as a child
}
console.log(failed ? `smoke: ${failed} failed` : `smoke: ok, dist ${mb} MB`);
process.exit(failed ? 1 : 0);
