// Talk lane check (step 5.6, stage 5b board 11): opens Dorcas's topic list (one asked, one new, the rest plain), checks its
// heading, that at most three questions show and the wheel scrolls the rest in, that her sniff spot waits by her feet
// (no Sniff row), and closes it with Esc and with a click outside. Run against a running server:
//   node tests/e2e/talk.ts [base URL, default http://localhost:5183/] [--shots <folder>]
// --shots saves the list at 1920x1080 and 844x390, in English and Dutch, as .webp. PW_CHROMIUM picks the browser, else Chrome.
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';
import type { GameState } from '../../src/shared/content.ts';
import { newGame } from '../../src/shared/engine.ts';
import { loadContent } from '../../src/shared/validate.ts';
import { STANDS } from '../../src/client/stands.ts';

const args = process.argv.slice(2);
const shots = args.includes('--shots') ? args[args.indexOf('--shots') + 1] : undefined;
const BASE = args.find((a) => /^https?:/.test(a)) ?? 'http://localhost:5183/';
const { pub } = loadContent();
const NL: Record<string, string> = JSON.parse(readFileSync('content/i18n/nl.json', 'utf8'));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const problems: string[] = [];

/** Dorcas in the kitchen: DO3 asked, E13 found (so DO6 is new), E14 found and JC3 heard (so DO5 and DO9 open: more than three questions), the rest plain. */
function save(): string {
  const s: GameState = { ...newGame(pub, 0, { sessionMinutes: 60 }), area: 'A07', poirot: 'A07' }; // Poirot asks (R1): he is with the cat
  s.notebook = [...s.notebook, 'DO3', 'E13', 'E14', 'JC3'];
  return JSON.stringify({ ...s, actStartedAt: Object.fromEntries(Object.keys(s.actStartedAt).map((k) => [k, Date.now()])) });
}

/** The texts of the open list (depth 21), empty when it is closed. */
const listTexts = (page: Page) => page.evaluate(() => {
  const r = (window as any).__game.scene.getScene('Room');
  const out: string[] = [];
  const walk = (o: any) => { if (o.type === 'Text' && o.text) out.push(o.text); o.list?.forEach(walk); };
  r.children.list.filter((o: any) => o.depth === 21 && o.visible).forEach(walk);
  return out;
});

const browser = process.env.PW_CHROMIUM ? await chromium.launch({ executablePath: process.env.PW_CHROMIUM }) : await chromium.launch({ channel: 'chrome' });
try {
  for (const lang of ['en', 'nl']) {
    for (const size of [{ width: 1920, height: 1080, phone: false }, { width: 844, height: 390, phone: true }]) {
      const name = `talk-${lang}-${size.width}x${size.height}`;
      const context = await browser.newContext({ viewport: size, deviceScaleFactor: size.phone ? 2 : 1, ...(size.phone ? { hasTouch: true, isMobile: true } : {}) });
      await context.addInitScript(([save, lang]) => {
        localStorage.setItem('cat-of-styles:save:v1', save!);
        localStorage.setItem('cat-of-styles:firstuse', JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps']));
        localStorage.setItem('cat-of-styles:lang', lang!);
      }, [save(), lang]);
      const page = await context.newPage();
      page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
      // Expose the game: the boot's preBoot callback (dev module or built bundle) also sets window.__game.
      await page.route(/\.(ts|js)(\?.*)?$/, async (route) => {
        const res = await route.fetch();
        const body = (await res.text()).replace(/preBoot:\s*\(?(\w+)\)?\s*=>\s*\{/, (_m, g) => `preBoot: (${g}) => { window.__game = ${g};`);
        await route.fulfill({ response: res, body });
      });
      await page.goto(BASE);
      const tap = async (x: number, y: number) => {
        const box = (await page.locator('canvas').boundingBox())!;
        const px = box.x + (x / 1920) * box.width, py = box.y + (y / 1080) * box.height;
        if (size.phone) await page.touchscreen.tap(px, py); else await page.mouse.click(px, py);
      };
      for (const label of ['Continue'].map((l) => (lang === 'nl' ? NL[l] || l : l))) {
        const at = await page.waitForFunction((l) => {
          const s = (window as any).__game?.scene.getScene('Title');
          const c = s?.sys.isActive() && s.children.list.find((o: any) => o.type === 'Container' && o.list?.some((t: any) => t.text === l));
          return c ? { x: c.x, y: c.y } : false;
        }, label, { timeout: 60_000 }).then((h) => h.jsonValue() as Promise<{ x: number; y: number }>);
        await tap(at.x, at.y);
      }
      await page.waitForFunction(() => { const r = (window as any).__game?.scene.getScene('Room'); return r?.sys.isActive() && r.puppet?.container?.active && !r.busy; }, undefined, { timeout: 60_000 });
      await sleep(800);
      const open = async () => {
        const feet = STANDS.A07.dorcas;
        await tap(feet.x, feet.y - 200);
        await page.waitForFunction(() => {
          const r = (window as any).__game.scene.getScene('Room');
          return r.children.list.some((o: any) => o.depth === 21 && o.type === 'Text');
        }, undefined, { timeout: 30_000 });
        await sleep(300);
      };
      await open();
      const texts = await listTexts(page);
      const ask = (lang === 'nl' ? NL['Ask {name}'] : 'Ask {name}').replace('{name}', 'Dorcas');
      if (!texts.includes(ask)) problems.push(`${name}: no "${ask}" heading (${texts.join(' | ')})`);
      if (texts.some((x) => /Sniff|snuffel/i.test(x))) problems.push(`${name}: a Sniff row (${texts.join(' | ')})`);
      if (texts.length - 1 > 3) problems.push(`${name}: more than three questions show (${texts.join(' | ')})`);
      if (!(await page.evaluate(() => (window as any).__game.scene.getScene('Room').children.list.some((o: any) => o.name === 'sniff:dorcas')))) problems.push(`${name}: no sniff spot by Dorcas`);
      if (!size.phone) { // the wheel scrolls one row in
        const box = (await page.locator('canvas').boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(0, 120);
        await sleep(200);
        const after = await listTexts(page);
        if (after[0] === texts[0]) problems.push(`${name}: the wheel did not scroll (${after.join(' | ')})`);
        await page.mouse.wheel(0, -120);
        await sleep(200);
      }
      if (!size.phone) await page.keyboard.press('Tab'); // the focus ring on the first row
      if (shots) {
        mkdirSync(shots, { recursive: true });
        await sharp(await page.screenshot()).webp({ quality: 82 }).toFile(`${shots}/${name}.webp`);
      }
      if (!size.phone) {
        await page.keyboard.press('Escape');
        await sleep(300);
        if ((await listTexts(page)).length) problems.push(`${name}: Esc did not close the list`);
        await open();
      }
      await tap(120, 1000); // outside the list
      await sleep(300);
      if ((await listTexts(page)).length) problems.push(`${name}: a click outside did not close the list`);
      if (!size.phone) { // the sniff spot: the cat goes and says what it smells (the room is busy while it speaks)
        await sleep(400);
        await tap(STANDS.A07.dorcas.x, STANDS.A07.dorcas.y - 6);
        const said = await page.waitForFunction(() => (window as any).__game.scene.getScene('Room').busy, undefined, { timeout: 8_000 }).then(() => true, () => false);
        if (!said) problems.push(`${name}: a tap on the sniff spot did nothing`);
      }
      console.log(`${name}: ${texts.join(' | ')}`);
      await context.close();
    }
  }
} finally {
  await browser.close();
}
console.log(problems.length ? `talk: ${problems.length} problems\n${problems.join('\n')}` : 'talk: ok');
process.exit(problems.length ? 1 : 0);
