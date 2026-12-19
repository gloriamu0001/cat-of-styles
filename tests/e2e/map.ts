// Step 5.7, Map and Who's who: opens each window from the menu, checks its title and that no text is under 19 game px or
// off the page, and closes it (Map: Esc, Who's who: a click outside, Map again: its ×).
// Run against a running game: node tests/e2e/map.ts [base URL, default http://localhost:5185/] [--shots]
// A dev server (npx vite --port 5185) works: the script hooks window.__game into src/client/main.ts as it loads. A built
// game needs window.__game set already (as tests/e2e/walkshots.ts does). --shots also saves screenshots, English and
// Dutch at 1920x1080 and 844x390, to docs/reviews/stage-5/map/.
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';
import type { GameState } from '../../src/shared/content.ts';
import { newGame } from '../../src/shared/engine.ts';
import { loadContent } from '../../src/shared/validate.ts';

const BASE = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'http://localhost:5185/';
const SHOTS = process.argv.includes('--shots');
const OUT = 'docs/reviews/stage-5/map';
const { pub } = loadContent();
const nl = JSON.parse(readFileSync('content/i18n/nl.json', 'utf8')) as Record<string, string>;

/** Act 1, the cat in A10 (the boudoir and more still shut), with everything Alfred's and Evie's profiles cite found. */
function save(): string {
  const s: GameState = newGame(pub, 0, { sessionMinutes: 60 });
  const cited = pub.characters.filter((c) => c.id === 'alfred' || c.id === 'evie').flatMap((c) => [...(c.profile?.where ?? []), ...(c.profile?.gain ?? []), ...(c.profile?.known ?? [])].map((f) => f.source));
  const state = { ...s, notebook: [...new Set([...s.notebook, ...cited])] };
  return JSON.stringify({ ...state, actStartedAt: Object.fromEntries(Object.keys(s.actStartedAt).map((k) => [k, Date.now()])) });
}

const browser = process.env.PW_CHROMIUM ? await chromium.launch({ executablePath: process.env.PW_CHROMIUM }) : await chromium.launch({ channel: 'chrome' });
const problems: string[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The visible texts of a scene, through its containers: text, game-space box, font size. */
const texts = (page: Page, key: string) => page.evaluate((k) => {
  const out: { text: string; x: number; y: number; w: number; h: number; size: number }[] = [];
  const shown = (o: any): boolean => o.visible !== false && o.alpha > 0 && (!o.parentContainer || shown(o.parentContainer));
  const walk = (list: any[]) => { for (const o of list) {
    if (o.list) walk(o.list);
    else if (o.type === 'Text' && o.text && shown(o)) { const b = o.getBounds(); out.push({ text: o.text, x: b.x, y: b.y, w: b.width, h: b.height, size: parseFloat(o.style.fontSize) }); }
  } };
  walk((window as any).__game.scene.getScene(k).children.list);
  return out;
}, key);

/** Clicks a point of the 1920 by 1080 page, which sits centred on a canvas that may be wider or taller (Scale.EXPAND). */
async function click(page: Page, x: number, y: number) {
  const box = (await page.locator('canvas').boundingBox())!;
  const [w, h] = await page.evaluate(() => [(window as any).__game.scale.width, (window as any).__game.scale.height]);
  await page.mouse.click(box.x + ((x + (w - 1920) / 2) / w) * box.width, box.y + ((y + (h - 1080) / 2) / h) * box.height);
}

async function open(lang: 'en' | 'nl', viewport: { width: number; height: number }): Promise<Page> {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(([save, lang]) => {
    localStorage.setItem('cat-of-styles:save:v1', save!);
    localStorage.setItem('cat-of-styles:firstuse', JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps']));
    localStorage.setItem('cat-of-styles:lang', lang!);
  }, [save(), lang]);
  await context.route('**/src/client/main.ts*', async (route) => { // dev only: hand the game to the page
    const r = await route.fetch();
    await route.fulfill({ response: r, body: `${await r.text()}\nwindow.__game = game;\n` });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${lang} ${viewport.width}: ${e.message}`));
  await page.goto(BASE);
  for (const label of ['Continue'].map((l) => (lang === 'nl' ? nl[l] ?? l : l))) {
    const at = await page.waitForFunction((l) => {
      const s = (window as any).__game?.scene.getScene('Title');
      const c = s?.sys.isActive() && s.children.list.find((o: any) => o.type === 'Container' && o.list?.some((t: any) => t.text === l));
      return c ? { x: c.x, y: c.y } : false;
    }, label, { timeout: 60_000 }).then((h) => h.jsonValue() as Promise<{ x: number; y: number }>);
    await click(page, at.x, at.y);
  }
  await page.waitForFunction(() => {
    const r = (window as any).__game?.scene.getScene('Room');
    return r?.sys.isActive() && r.puppet?.container?.active && !r.busy;
  }, undefined, { timeout: 60_000, polling: 'raf' });
  await sleep(1000);
  return page;
}

/** Opens a window from the menu and waits for its title; checks its texts. */
async function show(page: Page, what: string, kind: 'map' | 'suspects', title: string) {
  await page.evaluate((k) => (window as any).__game.scene.getScene('Hud').press(k), kind);
  await page.waitForFunction((t) => {
    const p = (window as any).__game.scene.getScene('Panel');
    const has = (list: any[]): boolean => list.some((o) => o.text === t || (o.list && has(o.list)));
    return p?.sys.isActive() && has(p.children.list);
  }, title, { timeout: 20_000 }).catch(() => { problems.push(`${what}: no title "${title}"`); });
  await sleep(500);
  const all = await texts(page, 'Panel');
  if (kind === 'map') { // no room name (or key line) over another (stage 5c: "Left-wing passage" over "Cavendish rooms")
    all.forEach((p, i) => all.slice(i + 1).forEach((q) => {
      if (p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h) problems.push(`${what}: "${p.text.slice(0, 30)}" overlaps "${q.text.slice(0, 30)}"`);
    }));
  }
  for (const x of all) {
    const min = x.text.length <= 1 ? 0 : 19; // the pager's arrows are icons
    if (x.size < min) problems.push(`${what}: "${x.text.slice(0, 40)}" is ${x.size} px`);
    if (x.x < 0 || x.y < 0 || x.x + x.w > 1920 || x.y + x.h > 1080) problems.push(`${what}: "${x.text.slice(0, 40)}" runs off the page`);
  }
}
const closed = (page: Page, what: string, how: string) => page.waitForFunction(() => !(window as any).__game.scene.getScene('Panel').sys.isActive(), undefined, { timeout: 5_000 })
  .catch(() => { problems.push(`${what}: ${how} did not close it`); });
const shoot = async (page: Page, name: string) => { if (SHOTS) await sharp(await page.screenshot()).webp({ quality: 82 }).toFile(`${OUT}/${name}.webp`); };

if (SHOTS) mkdirSync(OUT, { recursive: true });
try {
  for (const lang of ['nl', 'en'] as const) {
    for (const viewport of [{ width: 1920, height: 1080 }, { width: 844, height: 390 }]) {
      const tag = `${lang}-${viewport.width}`;
      const page = await open(lang, viewport);
      await show(page, `map ${tag}`, 'map', 'Styles Court');
      await shoot(page, `map-${tag}`);
      await page.keyboard.press('Escape');
      await closed(page, `map ${tag}`, 'Esc');
      await sleep(300);
      const tr = (k: string) => (lang === 'nl' ? nl[k] ?? k : k);
      const who = viewport.width < 1000 ? tr('The family').toUpperCase() : tr("Who's who at Styles"); // a phone has no title (stage 5c F10)
      await show(page, `who ${tag}`, 'suspects', who);
      if (viewport.width < 1000) { // a phone opens on the tree: pick Alfred (fourth in Tab order, after the window's ×) for his card
        await shoot(page, `who-tree-${tag}`);
        for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        await sleep(300);
      }
      await shoot(page, `who-${tag}`);
      await click(page, 10, 540); // outside the window
      await closed(page, `who ${tag}`, 'a click outside');
      await sleep(300);
      await show(page, `map again ${tag}`, 'map', 'Styles Court');
      const [x, y] = viewport.width < 1000 ? [1844, 76] : [1726, 135]; // ui/Window.ts: on the frame's corner, kept on the page
      await click(page, x, y); // the ×
      await closed(page, `map ${tag}`, 'its ×');
      console.log(`${tag}: done`);
      await page.context().close();
    }
  }
} finally {
  await browser.close();
}
console.log(problems.length ? `map: ${problems.length} problems\n${problems.join('\n')}` : 'map: ok');
process.exit(problems.length ? 1 : 0);
