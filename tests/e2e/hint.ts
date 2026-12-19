// Step 5.7 and stage 5b, Hint and Settings, in the dev server: opens Settings (checks its title, the three languages named
// in the current one, Speech advance, no Save code, Game status: Continue closes it and Restart asks first, and that ×, a
// click outside and Esc each close it) and Hint (the soft hint, then its inline "Clearer hint? Yes" gives the firm one; going on past it frees the room).
// Run: npx vite --port 5186 --strictPort, then node tests/e2e/hint.ts [base URL] [--shots]
// --shots saves the screens as WebP in docs/reviews/stage-5/hint/, at 1920x1080 and 844x390.
// The dev server's main.ts is rewritten on the way in so its preBoot also sets window.__game (as walkshots.ts does to dist/).
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';
import { newGame } from '../../src/shared/engine.ts';
import { loadContent } from '../../src/shared/validate.ts';

const BASE = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'http://localhost:5186/';
const SHOTS = process.argv.includes('--shots');
const OUT = process.env.OUT ?? 'docs/reviews/stage-5/hint';
const SAVE_KEY = 'cat-of-styles:save:v1'; // src/client/api.ts
const FIRST_USE_KEY = 'cat-of-styles:firstuse'; // src/client/firstUse.ts
const ALL_TIPS = JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps']);
const { pub } = loadContent();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const problems: string[] = [];
const check = (ok: boolean, what: string) => { if (!ok) problems.push(what); };

const st = newGame(pub, 0, { sessionMinutes: 60 });
const save = JSON.stringify({ ...st, actStartedAt: Object.fromEntries(Object.keys(st.actStartedAt).map((k) => [k, Date.now()])) });

/** The game point (x, y) of the last text object in `scene` (nested in containers) whose text is `label` (or starts with it), or false. */
const find = (page: Page, scene: string, label: string) => page.evaluate(([sc, l]) => {
  const s = (window as any).__game?.scene.getScene(sc);
  if (!s?.sys.isActive()) return false;
  let b: any;
  const walk = (list: any[]): void => {
    for (const o of list) {
      if (o.type === 'Text' && o.visible && (o.text === l || o.text.startsWith(l))) b = o.getBounds();
      if (o.list && o.visible) walk(o.list);
    }
  };
  walk(s.children.list);
  return b ? { x: b.centerX, y: b.centerY } : false;
}, [scene, label] as const);
const wait = async (page: Page, scene: string, label: string) => {
  if (process.env.DEBUG) console.log(`wait ${scene} ${label}`);
  for (let i = 0; i < 600; i++) { const at = await find(page, scene, label); if (at) return at; await sleep(100); }
  throw new Error(`no "${label}" in ${scene}`);
};
/** Clicks the game point (x, y), wherever the canvas sits on the page. */
const click = async (page: Page, at: { x: number; y: number }) => {
  const box = (await page.locator('canvas').boundingBox())!;
  const g = await page.evaluate(() => { const s = (window as any).__game.scale.gameSize; return { width: s.width as number, height: s.height as number }; }); // the page sits centred on a wider canvas on a phone
  await page.mouse.click(box.x + ((at.x + (g.width - 1920) / 2) * box.width) / g.width, box.y + ((at.y + (g.height - 1080) / 2) * box.height) / g.height);
};
/** Taps what shows `label` in the Panel; on a phone, on the hit area under it. */
const tap = async (page: Page, label: string, phone: boolean) => {
  const at = await wait(page, 'Panel', label);
  if (!phone) return click(page, at);
  await page.evaluate((p) => {
    const s = (window as any).__game.scene.getScene('Panel');
    s.input._list.filter((o: any) => o.type === 'Zone' && o.visible && o.getBounds().contains(p.x, p.y)).at(-1)?.emit('pointerup', {});
  }, at);
};
const panelOpen = (page: Page) => page.evaluate(() => !!(window as any).__game.scene.getScene('Panel').sys.isActive());
const press = (page: Page, b: string) => page.evaluate((x) => (window as any).__game.scene.getScene('Hud').press(x), b);
const shoot = async (page: Page, name: string) => { if (SHOTS) await sharp(await page.screenshot()).webp({ quality: 82 }).toFile(`${OUT}/${name}.webp`); };
const free = (page: Page) => page.waitForFunction(() => {
  const r = (window as any).__game?.scene.getScene('Room');
  return r?.sys.isActive() && !r.busy && r.puppet?.drive && !r.puppet.drive.moving;
}, undefined, { timeout: 60_000, polling: 200 });

const browser = process.env.PW_CHROMIUM ? await chromium.launch({ executablePath: process.env.PW_CHROMIUM }) : await chromium.launch({ channel: 'chrome' });
try {
  for (const [w, h] of [[1920, 1080], [844, 390]].filter(([w]) => !process.env.ONLY || process.env.ONLY === String(w))) {
    const size = `${w}x${h}`;
    const phone = w < 1000;
    const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
    await context.addInitScript(([k, v, fk, fv]) => {
      if (sessionStorage.getItem('seeded')) return; // a reload after a language switch keeps the game's own choices
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(k!, v!); localStorage.setItem(fk!, fv!); localStorage.setItem('cat-of-styles:lang', 'en');
    }, [SAVE_KEY, save, FIRST_USE_KEY, ALL_TIPS]);
    await context.route(/\/src\/client\/main\.ts/, async (route) => {
      const res = await route.fetch();
      const body = (await res.text()).replace(/preBoot:\s*\((\w+)\)\s*=>\s*\{/, (m, g) => `${m} window.__game = ${g};`);
      await route.fulfill({ response: res, body });
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => problems.push(`${size}: ${e.message}`));
    await page.goto(BASE);
    for (const label of ['Continue']) await click(page, await wait(page, 'Title', label));
    await free(page).catch(async (e) => { await page.screenshot({ path: `${process.env.TMPDIR ?? '/tmp'}/hint-stuck-${size}.png` }); throw e; });
    await sleep(800);

    // Settings in each language: the language switch closes it and redraws the room; it opens again in the new language.
    await press(page, 'settings');
    await wait(page, 'Panel', 'Settings');
    await sleep(400);
    await shoot(page, `settings-en-${size}`);
    check(!(await find(page, 'Panel', 'Save code')), `${size}: Settings still shows Save code`);
    // Speech advance: Manual sets the stored switch, Auto clears it.
    await tap(page, 'Manual', phone);
    await sleep(200);
    check(await page.evaluate(() => localStorage.getItem('cat-of-styles:wait') === '1'), `${size}: Manual did not switch Speech advance`);
    await tap(page, 'Auto', phone);
    await sleep(200);
    check(await page.evaluate(() => localStorage.getItem('cat-of-styles:wait') === '0'), `${size}: Auto did not switch Speech advance`);
    // Each language is named in the current one: "Dutch" in English, "Chinees" in Dutch, "英语" in Chinese.
    for (const [lang, title, name] of [['nl', 'Opties', 'Dutch'], ['zh', '设置', 'Chinees'], ['en', 'Settings', '英语']] as const) {
      await tap(page, name, phone);
      await sleep(600);
      await free(page);
      await press(page, 'settings');
      await wait(page, 'Panel', title);
      await sleep(400);
      if (lang !== 'en') await shoot(page, `settings-${lang}-${size}`);
    }

    // Restart asks in place; Keep playing takes the check away.
    await tap(page, 'Restart', phone);
    await wait(page, 'Panel', 'Your saved game will be lost.');
    check((await page.evaluate(() => {
      const p = (window as any).__game.scene.getScene('Panel');
      let n = 0;
      const walk = (o: any) => { if (o.type === 'Text' && o.visible && o.text === 'Restart') n++; if (o.visible !== false) o.list?.forEach(walk); };
      p.children.list.forEach(walk);
      return n;
    })) === 1, `${size}: "Restart" shows more than once`);
    await sleep(200);
    await shoot(page, `settings-restart-${size}`);
    await tap(page, 'Keep playing', phone);
    await sleep(200);
    check(!(await find(page, 'Panel', 'Keep playing')), `${size}: Keep playing left the check up`);
    // Continue goes back to the game.
    await tap(page, 'Continue', phone);
    await sleep(300);
    check(!(await panelOpen(page)), `${size}: Continue did not close Settings`);
    await press(page, 'settings');
    await wait(page, 'Panel', 'Settings');
    await sleep(300);

    // Esc, a click outside and × each close it.
    await page.keyboard.press('Escape');
    await sleep(300);
    check(!(await panelOpen(page)), `${size}: Esc did not close Settings`);
    await press(page, 'settings');
    await wait(page, 'Panel', 'Settings');
    await sleep(300);
    await click(page, { x: 30, y: 1050 });
    await sleep(300);
    check(!(await panelOpen(page)), `${size}: a click outside did not close Settings`);
    await press(page, 'settings');
    await wait(page, 'Panel', 'Settings');
    await sleep(300);
    const x = await page.evaluate(() => {
      const p = (window as any).__game.scene.getScene('Panel');
      const c = p.win.root.list.find((o: any) => o.list?.some((i: any) => i.texture?.key?.startsWith('ui:close')));
      return { x: c.x, y: c.y };
    });
    await click(page, x);
    await sleep(300);
    check(!(await panelOpen(page)), `${size}: × did not close Settings`);

    // Hint: the soft one, then its inline "Clearer hint? Yes" gives the firm one; going on past the firm one frees the room.
    await free(page);
    await press(page, 'hint');
    const hint = pub.hints.find((x) => x.id === 'bedroom')!;
    await wait(page, 'Room', hint.soft);
    await wait(page, 'Room', 'Clearer hint?');
    const yes = await wait(page, 'Room', 'Yes');
    await sleep(300);
    await shoot(page, `hint-soft-${size}`);
    await click(page, yes);
    await wait(page, 'Room', hint.firm);
    await sleep(700);
    await shoot(page, `hint-firm-${size}`);
    await page.keyboard.press('ArrowRight'); // ignoring the question: the line goes on and nothing waits for an answer
    await free(page);
    await context.close();
    console.log(`${size}: ok`);
  }
} finally {
  if (problems.length) console.log(problems.join("\n"));
  await browser.close();
}
if (problems.length) { console.log(problems.join('\n')); process.exit(1); }
console.log('hint and settings: ok');
