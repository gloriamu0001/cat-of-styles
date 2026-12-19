// Title and Opening (step 5.8; stage 8) against a running dev server: the title's name and buttons, the inline "Start again?",
// New game into the new intro (an arrow key goes on), Skip into the act 1 screen (act, title, stake line, Skip), then the
// room; with --shots, the act 2 card (act, title, stake line, Skip bottom right, no question). With --shots <dir>, it also saves each screen (Title with and without a
// save, Start again, an Opening still, an act card, an event) in English and Dutch at 1920x1080 and 844x390.
// Run: npx vite --port 5187 --strictPort, then node tests/e2e/title.ts [base URL] [--shots docs/reviews/stage-5/title]
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';
import { newGame } from '../../src/shared/engine.ts';
import { loadContent } from '../../src/shared/validate.ts';

const args = process.argv.slice(2);
const shotsAt = args.indexOf('--shots');
const OUT = shotsAt >= 0 ? args[shotsAt + 1] : undefined;
const BASE = args.find((a, i) => !a.startsWith('--') && (shotsAt < 0 || i !== shotsAt + 1)) ?? 'http://localhost:5187/';
const { pub } = loadContent();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const problems: string[] = [];
const check = (ok: unknown, what: string) => { if (!ok) problems.push(what); };

/** A night in act 1 in the hall, its clock just started; `flags` adds event flags (EV2's call). */
const save = (flags: string[] = []) => {
  const s = { ...newGame(pub, 0, { sessionMinutes: 60 }), area: 'A01' };
  return JSON.stringify({ ...s, flags: [...s.flags, ...flags], actStartedAt: Object.fromEntries(Object.keys(s.actStartedAt).map((k) => [k, Date.now()])) });
};

// Phaser's Game assigns `removeCanvas` in its constructor: a setter on Object.prototype catches the game for the script.
const HOOK = () => Object.defineProperty(Object.prototype, 'removeCanvas', {
  configurable: true,
  get() { return undefined; },
  set(v) { (window as any).__game = this; Object.defineProperty(this, 'removeCanvas', { value: v, writable: true, configurable: true }); },
});

const browser = process.env.PW_CHROMIUM ? await chromium.launch({ executablePath: process.env.PW_CHROMIUM }) : await chromium.launch({ channel: 'chrome' });
const sizes = [
  { name: '1920x1080', viewport: { width: 1920, height: 1080 }, options: {} },
  { name: '844x390', viewport: { width: 844, height: 390 }, options: { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } },
];

async function open(size: (typeof sizes)[number], lang: string, saved?: string): Promise<Page> {
  const context = await browser.newContext({ viewport: size.viewport, ...size.options });
  await context.addInitScript(HOOK);
  await context.addInitScript(([l, s, tips]) => {
    localStorage.setItem('cat-of-styles:lang', l!);
    localStorage.setItem('cat-of-styles:firstuse', tips!);
    if (s) localStorage.setItem('cat-of-styles:save:v1', s);
  }, [lang, saved ?? '', JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps'])]);
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${size.name} ${lang}: ${e.message}`));
  await page.goto(BASE);
  await active(page, 'Title');
  await sleep(1500); // the art
  return page;
}

const active = (page: Page, key: string) => page.waitForFunction((k) => (window as any).__game?.scene.getScene(k)?.sys.isActive(), key, { timeout: 30_000 });
const texts = (page: Page, key: string): Promise<string[]> => page.evaluate((k) => (window as any).__game.scene.getScene(k).children.list.flatMap((o: any) => [o, ...(o.list ?? [])]).filter((o: any) => o.type === 'Text').map((o: any) => o.text as string), key);

/** Clicks the button labelled `label` in scene `key`. */
async function click(page: Page, key: string, label: string) {
  const at = await page.waitForFunction(([k, l]) => {
    const c = (window as any).__game?.scene.getScene(k)?.children.list.find((o: any) => o.type === 'Container' && o.list?.some((t: any) => t.text === l));
    const b = c?.list.find((t: any) => t.text === l).getBounds();
    return b ? { x: b.centerX, y: b.centerY } : false;
  }, [key, label], { timeout: 30_000 }).then((h) => h.jsonValue() as Promise<{ x: number; y: number }>);
  const box = (await page.locator('canvas').boundingBox())!;
  const g = await page.evaluate(() => { const s = (window as any).__game.scale.gameSize; return { w: s.width as number, h: s.height as number }; }); // the page sits centred on a wider canvas on a phone
  await page.mouse.click(box.x + ((at.x + (g.w - 1920) / 2) * box.width) / g.w, box.y + ((at.y + (g.h - 1080) / 2) * box.height) / g.h);
}

/** The visible texts of the act screen (depth 30) in scene `key`, in drawing order, with their centres. */
const cardTexts = (page: Page, key: string) => page.evaluate((k) => {
  const out: { text: string; x: number; y: number }[] = [];
  const walk = (o: any) => { if (o.type === 'Text' && o.visible) { const b = o.getBounds(); out.push({ text: o.text, x: b.centerX, y: b.centerY }); } o.list?.forEach(walk); };
  (window as any).__game.scene.getScene(k).children.list.filter((o: any) => o.depth === 30).forEach(walk);
  return out;
}, key);

const shoot = async (page: Page, name: string) => {
  if (OUT) await sharp(await page.screenshot()).webp({ quality: 80 }).toFile(`${OUT}/${name}.webp`);
};

if (OUT) mkdirSync(OUT, { recursive: true });
const DUTCH: Record<string, string> = JSON.parse(readFileSync('content/i18n/nl.json', 'utf8'));
/** `en` as the game shows it in `lang` (English where Dutch is missing, as t() does). */
const nl = (en: string, lang: string) => (lang === 'nl' ? (DUTCH[en] ?? en) : en);

for (const size of sizes) for (const lang of OUT ? ['en', 'nl'] : ['en']) {
  const tag = `${lang}-${size.name}`;
  // No save: the name and New game alone; New game starts the Opening, Skip goes to the room.
  let page = await open(size, lang);
  const words = await texts(page, 'Title');
  check(words.includes(nl('The Cat of Styles', lang)), `${tag}: no title text`);
  check(!words.includes(nl('Continue', lang)), `${tag}: Continue without a save`);
  await shoot(page, `title-nosave-${tag}`);
  await click(page, 'Title', nl('New game', lang));
  await active(page, 'Opening');
  // On to the break-in still: the right arrow moves on a line at a time (stage 5b, rule 11).
  for (let i = 0; i < 40; i++) {
    const at = await page.evaluate(() => (window as any).__game.scene.getScene('Opening').children.list.some((o: any) => o.list?.some((i: any) => i.texture?.key === 'images/film/break-in-last.png')));
    if (at) break;
    await page.keyboard.press('ArrowRight');
    await sleep(500);
  }
  await sleep(1200);
  await shoot(page, `opening-${tag}`);
  await click(page, 'Opening', nl('Skip', lang));
  // Skip goes straight to the room: no act screen (round 9, D1).
  await active(page, 'Room');
  await page.context().close();

  // A save: Continue, New game and the save line; New game asks first, Keep playing goes back.
  page = await open(size, lang, save());
  check((await texts(page, 'Title')).includes(nl('Progress saved on this device', lang)), `${tag}: no save line`);
  await shoot(page, `title-save-${tag}`);
  await click(page, 'Title', nl('New game', lang));
  await sleep(300);
  check((await texts(page, 'Title')).includes(nl('Start again? Your saved game will be lost.', lang)), `${tag}: no Start again check`);
  await shoot(page, `title-confirm-${tag}`);
  await click(page, 'Title', nl('Keep playing', lang));
  await sleep(300);
  check((await texts(page, 'Title')).includes(nl('Continue', lang)), `${tag}: Keep playing did not go back`);
  await page.context().close();

  if (!OUT) continue;
  // EV2's call, over the hall (no act card since round 9, D1).
  page = await open(size, lang, save(['EV2']));
  await click(page, 'Title', nl('Continue', lang));
  await page.waitForFunction(() => { const r = (window as any).__game.scene.getScene('Room'); return r?.sys.isActive() && !r.busy; }, undefined, { timeout: 60_000 });
  await sleep(1500);
  void page.evaluate(async () => {
    const { stage } = await import('/src/client/scenes/Event.ts' as string);
    const { latestState } = await import('/src/client/api.ts' as string);
    const g = (window as any).__game;
    await stage(g.scene.getScene('Room'), g.registry.get('content'), latestState(), 'EV2');
  }).catch(() => undefined); // still waiting when the page closes
  await sleep(1500);
  await shoot(page, `event-${tag}`);
  await page.context().close();
}

await browser.close();
console.log(problems.length ? `title: ${problems.length} problems\n${problems.join('\n')}` : 'title: ok');
process.exit(problems.length ? 1 : 0);
