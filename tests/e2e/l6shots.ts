// Lane L6 screenshots (stage 8) on a dev server at :5316: notice card, the meow call, the busy notice, a smell row, a document the cat found alone.
import { chromium, type Page } from 'playwright';
import { loadContent } from '../../src/shared/validate.ts';
import { newGame } from '../../src/shared/engine.ts';
import type { GameState } from '../../src/shared/content.ts';
const BASE = 'http://localhost:5316/', OUT = 'docs/reviews/stage-8/l6';
const { pub } = loadContent();
const PANEL = '/src/client/scenes/Panel.ts'; // the dev server's module, the game's own instance
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM });
const errors: string[] = [];
async function open(size: [number, number], st: Partial<GameState>): Promise<Page> {
  const s: GameState = { ...newGame(pub, 0, { sessionMinutes: 60 }), ...st } as GameState;
  const save = JSON.stringify({ ...s, actStartedAt: Object.fromEntries(Object.keys(s.actStartedAt).map((k) => [k, Date.now()])) });
  const phone = size[1] < 500;
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, ...(phone ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
  await ctx.addInitScript((save) => {
    localStorage.setItem('cat-of-styles:save:v1', save);
    localStorage.setItem('cat-of-styles:firstuse', JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps']));
  }, save);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route(/\.(ts|js)(\?.*)?$/, async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/preBoot:\s*\(?(\w+)\)?\s*=>\s*\{/, (_m, g) => `preBoot: (${g}) => { window.__game = ${g};`);
    await route.fulfill({ response: res, body });
  });
  await page.goto(BASE);
  const at = await page.waitForFunction(() => {
    const s = (window as any).__game?.scene.getScene('Title');
    const c = s?.sys.isActive() && s.children.list.find((o: any) => o.type === 'Container' && o.list?.some((t: any) => t.text === 'Continue'));
    return c ? { x: c.x, y: c.y } : false;
  }, undefined, { timeout: 60_000 }).then((h) => h.jsonValue() as Promise<{ x: number; y: number }>);
  const box = (await page.locator('canvas').boundingBox())!;
  const g = await page.evaluate(() => ({ w: (window as any).__game.scale.gameSize.width, h: (window as any).__game.scale.gameSize.height }));
  void g; const px = box.x + (at.x / 1920) * box.width, py = box.y + (at.y / 1080) * box.height; // as talk.ts
  if (phone) await page.touchscreen.tap(px, py); else await page.mouse.click(px, py);
  await page.waitForFunction(() => { const r = (window as any).__game?.scene.getScene('Room'); return r?.sys.isActive() && r.puppet && !r.busy; }, undefined, { timeout: 60_000 });
  return page;
}
const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}.png` });
const catCss = (page: Page) => page.evaluate(() => {
  const g = (window as any).__game, r = g.scene.getScene('Room'), b = r.puppet.container.getBounds(), cam = r.cameras.main, c = g.canvas.getBoundingClientRect(), k = c.width / g.scale.gameSize.width;
  return { x: c.x + (cam.x + (b.centerX - cam.worldView.x) * cam.zoom) * k, y: c.y + (cam.y + (b.centerY + b.height * 0.2 - cam.worldView.y) * cam.zoom) * k };
});
for (const size of (process.argv.includes('--phone') ? [[844, 390]] : process.argv.includes('--desk') ? [[1920, 1080]] : [[1920, 1080], [844, 390]]) as [number, number][]) {
  const tag = `${size[0]}x${size[1]}`, phone = size[1] < 500;
  // 1 and 2: the hall in act 2, Poirot away: the scene notice, then the meow brings him in at the nearest door.
  let page = await open(size, { area: 'A01', poirot: 'A10', act: 2, notebook: ['JC1'] });
  await sleep(1200); await shot(page, `notice-${tag}`);
  await sleep(4500);
  { const b = (await page.locator('canvas').boundingBox())!; const fx = b.x + b.width * 0.62, fy = b.y + b.height * 0.85; // open floor, away from John
    if (phone) await page.touchscreen.tap(fx, fy); else await page.mouse.click(fx, fy); }
  await sleep(3500);
  const c = await catCss(page);
  if (phone) await page.touchscreen.tap(c.x, c.y); else await page.mouse.click(c.x, c.y);
  await sleep(450); await shot(page, `meow-walkin-${tag}`);
  for (let i = 0; i < 12; i++) { await sleep(250); if (await page.evaluate(() => (window as any).__game.scene.getScene('Room').children.list.some((o: any) => o.depth >= 20 && o.visible && o.type === 'Container'))) break; }
  await sleep(300); await shot(page, `meow-arrived-${tag}`);
  console.log(tag, await page.evaluate(() => (window as any).__game.scene.getScene('Room').children.list.filter((o: any) => o.depth >= 5).map((o: any) => o.type + ':' + o.depth).join(' ')));
  await page.context().close();
  // 3: the busy notice (staged: the room marked as playing an event, as during EV1's sounds).
  page = await open(size, { area: 'A01', poirot: 'A10', act: 2, notebook: ['JC1', 'S1'] });
  await sleep(800);
  await page.evaluate(() => { const r = (window as any).__game.scene.getScene('Room'); r.playing = true; void r.call(); });
  await sleep(900); await shot(page, `busy-${tag}`);
  await page.context().close();
  // 4 and 5: Alfred smelled, the bottle found alone; the notebook on his page and on Evidence.
  page = await open(size, { area: 'A05', poirot: 'A05', act: 2, notebook: ['JC1', 'AL5', 'smell:alfred:0', 'E01', 'E14'] });
  await sleep(800);
  await page.evaluate(async (m) => { const { openPanel } = await import(m); openPanel((window as any).__game.scene.getScene('Room'), 'notebook'); }, PANEL);
  await sleep(1800); await shot(page, `alone-${tag}`);
  await page.evaluate(async (m) => { const { closePanel } = await import(m); closePanel((window as any).__game); }, PANEL);
  await sleep(600);
  await page.evaluate(async (m) => { const { openPanel } = await import(m); openPanel((window as any).__game.scene.getScene('Room'), 'suspects', 'alfred'); }, PANEL);
  await sleep(1800);
  if (!phone) { const b = (await page.locator('canvas').boundingBox())!; await page.mouse.move(b.x + b.width * 0.74, b.y + b.height * 0.62); for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 120); await sleep(150); } }
  await sleep(400); await shot(page, `smell-who-${tag}`);
  await page.context().close();
}
await browser.close();
console.log('errors:', errors.length, errors.slice(0, 5).join(' | '));
