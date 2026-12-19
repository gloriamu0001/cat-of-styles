// Step 5.9 check on a running dev server: Make your case opens, shows its title and closes (Esc); the Verdict shows its
// title; the reveal shows its strip. With --shots, also saves the screens for Gloria in docs/reviews/stage-5/solve/
// (or $OUT, in the languages of $LANGS, default en,nl).
// Run: npm run dev (or npx vite --port <port>), then  node tests/e2e/solve.ts [base URL] [--shots]
// Needs assets/reveal/ (node tools/reveal.ts). The game is reached through window.__game, set by rewriting the dev
// server's main.ts on the way in; nothing in the game itself changes.
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';
import { apply, newGame } from '../../src/shared/engine.ts';
import { corePath } from '../../src/shared/solver.ts';
import { loadContent } from '../../src/shared/validate.ts';

const BASE = process.argv.find((a) => a.startsWith('http')) ?? 'http://localhost:5188/';
const SHOTS = process.argv.includes('--shots');
const OUT = process.env.OUT ?? 'docs/reviews/stage-5/solve';
const { pub } = loadContent();
let s = newGame(pub, 0, { sessionMinutes: 60 });
for (const a of corePath(pub)) s = apply(pub, s, a, 0).state;
const SAVE = JSON.stringify({ ...s, area: 'A02', accusation: {}, actStartedAt: Object.fromEntries(Object.keys(s.actStartedAt).map((k) => [k, Date.now()])) });
const TIPS = JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps']);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const problems: string[] = [];

/** The texts the scene `key` shows now, its windows' and containers' included. */
const texts = (page: Page, key: string) => page.evaluate((k) => {
  const out: string[] = [];
  const walk = (o: any) => { if (o.type === 'Text' && o.visible) out.push(o.text); o.list?.forEach(walk); };
  (window as any).__game.scene.getScene(k).children.list.forEach(walk);
  return out;
}, key);
const expectText = async (page: Page, key: string, want: string, where: string) => {
  const all = await texts(page, key);
  if (!all.some((x) => x.includes(want))) problems.push(`${where}: no "${want}" in ${key} (${all.slice(0, 6).join(' | ')})`);
};

async function open(size: { width: number; height: number }, lang: string): Promise<Page> {
  const phone = size.width < 1000;
  const context = await browser.newContext({ viewport: size, deviceScaleFactor: phone ? 2 : 1, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
  await context.addInitScript(([save, tips, l]) => {
    localStorage.setItem('cat-of-styles:save:v1', save!);
    localStorage.setItem('cat-of-styles:firstuse', tips!);
    localStorage.setItem('cat-of-styles:lang', l!);
  }, [SAVE, TIPS, lang]);
  await context.route(/\/src\/client\/main\.ts/, async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/startClock\(game, content\)/, 'window.__game = game; $&');
    await route.fulfill({ response: res, body });
  });
  await context.route(/\.mp3(\?|$)/, (route) => route.abort()); // no voices: each line turns at a click, not after its audio
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${size.width} ${lang}: ${e.message}`));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => (window as any).__game?.scene.getScene('Title')?.sys.isActive(), undefined, { timeout: 60_000 });
  await page.evaluate(() => { const g = (window as any).__game; g.scene.stop('Title'); g.scene.start('Room'); g.scene.run('Hud'); });
  await page.waitForFunction(() => (window as any).__game.scene.getScene('Room').sys.isActive(), undefined, { timeout: 60_000 });
  await sleep(4000);
  return page;
}

const shoot = async (page: Page, name: string) => {
  if (SHOTS) await sharp(await page.screenshot()).webp({ quality: 82 }).toFile(`${OUT}/${name}.webp`);
};
/** Runs `f` on the Case scene, then repaints it. */
const onCase = (page: Page, f: string) => page.evaluate((code) => {
  const c = (window as any).__game.scene.getScene('Case');
  new Function('c', code)(c);
}, f);

const browser = await chromium.launch({ channel: 'chrome' });
for (const size of [{ width: 1920, height: 1080 }, { width: 844, height: 390 }].filter((s) => !process.env.ONLY || process.env.ONLY === String(s.width))) {
  for (const lang of SHOTS ? (process.env.LANGS ?? 'en,nl').split(',') : ['en']) {
    const tag = `${lang}-${size.width}x${size.height}`;
    const page = await open(size, lang);
    // Make your case, opened as Solve opens it; closed with Esc.
    const launch = async () => {
      await page.evaluate(() => { const g = (window as any).__game; g.scene.pause('Room'); g.scene.run('Case', { from: 'Room' }); });
      await page.waitForFunction(() => (window as any).__game.scene.getScene('Case').sys.isActive(), undefined, { timeout: 30_000 }); // after its preload
      await sleep(500);
    };
    await launch();
    if (lang === 'en') await expectText(page, 'Case', 'Make your case', tag);
    await page.keyboard.press('Escape');
    await sleep(400);
    if (await page.evaluate(() => (window as any).__game.scene.getScene('Case').sys.isActive())) problems.push(`${tag}: Esc did not close Make your case`);
    await launch();
    await onCase(page, "c.who = ['alfred', 'evie', 'john']; c.refresh.forEach((r) => r());"); // one name or more
    await shoot(page, `case-who-${tag}`);
    await onCase(page, "c.step = 1; c.picks.how = 'c'; c.draw();");
    await shoot(page, `case-how-${tag}`);
    await onCase(page, "c.step = 2; c.picks.why = 'c'; c.draw();");
    await shoot(page, `case-why-${tag}`);
    await onCase(page, 'void c.next();'); // Submit: both beside John is Half right, the bottle Right, the house Not quite
    await sleep(1500);
    if (lang === 'en') await expectText(page, 'Case', 'Poirot weighs your case', tag);
    await shoot(page, `verdict-${tag}`);
    // Hear the whole story.
    await page.evaluate(() => {
      const g = (window as any).__game;
      for (const x of g.scene.getScenes(false)) { const k = x.sys.settings.key; if (k !== 'Hud' && (x.sys.isActive() || x.sys.isPaused())) g.scene.stop(k); }
      g.scene.start('Reveal');
    });
    const box = (await page.locator('canvas').boundingBox())!;
    const click = () => page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.3); // above "Play again", once it shows
    const until = async (test: string, what: string) => {
      for (let i = 0; i < 200; i++) {
        if (await page.evaluate((code) => new Function('g', 'r', `return ${code}`)((window as any).__game, (window as any).__game.scene.getScene('Reveal')), test)) return true;
        await click();
        await sleep(150);
      }
      problems.push(`${tag}: the reveal never reached ${what}`);
      return false;
    };
    if (await until('r.step === 1', 'step 2')) { await sleep(1200); await shoot(page, `reveal-step2-${tag}`); }
    if (lang === 'en') await expectText(page, 'Reveal', 'False trails', tag); // every step named, on a phone too
    if (await until("g.textures.exists('reveal/ST-FLASH-CHEMIST.webp')", 'the chemist flashback')) { await sleep(1500); await shoot(page, `reveal-step5-${tag}`); }
    await page.context().close();
  }
}
await browser.close();
console.log(problems.length ? `solve: ${problems.length} problems\n${problems.join('\n')}` : 'solve: ok');
process.exit(problems.length ? 1 : 0);
