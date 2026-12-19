// Step 5.3 check on the dev server (spec: Speech; stage 5b rules 10 to 14): the cat's bubble, only as wide as its words; a
// paged bubble that the right and left arrows turn and then close; a subtitle with its speaker's portrait; Skip bottom
// right, which Enter presses; no go-on tag. At 1920x1080 and 844x390, in English and Dutch. Screenshots go to
// docs/reviews/stage-5/speech/ (OUT=<dir> to put them elsewhere).
// Run: npx vite --port 5181 --strictPort, then node tests/e2e/speech.ts [base URL, default http://localhost:5181/]
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';
import type { Cue, GameState } from '../../src/shared/content.ts';
import { newGame } from '../../src/shared/engine.ts';
import { loadContent } from '../../src/shared/validate.ts';

const BASE = process.argv[2] ?? 'http://localhost:5181/';
const OUT = process.env.OUT ?? 'docs/reviews/stage-5/speech';
const SAVE_KEY = 'cat-of-styles:save:v1', FIRST_USE_KEY = 'cat-of-styles:firstuse', LANG_KEY = 'cat-of-styles:lang', WAIT_KEY = 'cat-of-styles:wait';
const ALL_TIPS = JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps']);
const nl = JSON.parse(readFileSync('content/i18n/nl.json', 'utf8')) as Record<string, string>;
const { pub } = loadContent();

const SHORT: Cue = { kind: 'cat', text: "Dorcas, the parlourmaid, calling John. Alfred's room is next door." };
const LONG: Cue = { kind: 'cat', text: "Paper spills stand in two vases among a row of prim ornaments. Poirot set the whole row perfectly straight when he came in. You nudge a vase. Poirot catches it. 'Non, non. Order, mon chat!'" };
const JOHN: Cue = { kind: 'speech', speaker: 'john', text: "Through Alfred's room. Break it in!" };
const DORCAS: Cue = { kind: 'speech', speaker: 'dorcas', text: "Her sleeping powders? Miss Cynthia made them up in June. When I tidied her drawer, the last Saturday in June, there were five in the box. She's taken two since, for she always tells me. The last was Sunday. That box ought not to be empty, sir." };

const SIZES = [
  { name: '1920', viewport: { width: 1920, height: 1080 }, options: { deviceScaleFactor: 1 } },
  { name: '844', viewport: { width: 844, height: 390 }, options: { deviceScaleFactor: 2, hasTouch: true, isMobile: true } },
];
const WOOL: Cue = { kind: 'cat', text: 'Wool.' };
const SHOTS: { file: string; lang: 'en' | 'nl'; cue: Cue; paged?: boolean; skip?: boolean }[] = [
  { file: 'bubble', lang: 'en', cue: SHORT },
  { file: 'bubble-short', lang: 'en', cue: WOOL, skip: true },
  { file: 'bubble-pages', lang: 'en', cue: LONG, paged: true },
  { file: 'subtitle', lang: 'en', cue: JOHN },
  { file: 'nl-bubble-pages', lang: 'nl', cue: LONG },
  { file: 'nl-subtitle-pages', lang: 'nl', cue: DORCAS },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const problems: string[] = [];

/** A new game in A02, every first-use tip seen, in `lang`. */
function save(): string {
  const s: GameState = { ...newGame(pub, 0, { sessionMinutes: 60 }), area: 'A02' };
  return JSON.stringify({ ...s, actStartedAt: Object.fromEntries(Object.keys(s.actStartedAt).map((k) => [k, Date.now()])) });
}

/** The width of the cue player's bubble or subtitle (the first container under its text layer), in game px. */
const frameWidth = (page: Page) => page.evaluate(() => {
  const r = (window as any).__game.scene.getScene('Room');
  const root = r.children.list.find((o: any) => o.depth === 30);
  return root?.list[3]?.list[0]?.width as number | undefined;
});

/** The texts the cue player shows now (its root sits at depth 30 in the Room scene). */
const shown = (page: Page) => page.evaluate(() => {
  const r = (window as any).__game.scene.getScene('Room');
  const out: string[] = [];
  const walk = (o: any) => { if (o.type === 'Text' && o.visible && o.text) out.push(o.text); o.list?.forEach(walk); };
  r.children.list.filter((o: any) => o.depth === 30).forEach(walk);
  return out;
});

const browser = await chromium.launch({ channel: 'chrome' });
mkdirSync(OUT, { recursive: true });
try {
  for (const size of SIZES) {
    for (const shot of SHOTS) {
      const context = await browser.newContext({ viewport: size.viewport, ...size.options });
      await context.addInitScript((kv) => { for (let i = 0; i < kv.length; i += 2) localStorage.setItem(kv[i], kv[i + 1]); }, [SAVE_KEY, save(), FIRST_USE_KEY, ALL_TIPS, LANG_KEY, shot.lang]);
      // The dev server serves main.ts as a module: hand its game to the page.
      await context.route(/\/src\/client\/main\.ts/, async (route) => {
        const res = await route.fetch();
        const body = (await res.text()).replace(/preBoot:\s*\((\w+)\)\s*=>\s*\{/, (m, g) => `${m}window.__game=${g};`);
        await route.fulfill({ response: res, body });
      });
      const page = await context.newPage();
      page.on('pageerror', (e) => problems.push(`${shot.file} ${size.name}: ${e.message}`));
      await page.goto(BASE);
      // Click "Continue" again until the room is up and free (a click can land before a button is live).
      const labels = ['Continue'].map((l) => (shot.lang === 'nl' ? nl[l] : l));
      for (let tries = 0; ; tries++) {
        const state = await page.evaluate((labels) => {
          const g = (window as any).__game, r = g?.scene.getScene('Room'), s = g?.scene.getScene('Title');
          if (r?.sys.isActive() && r.puppet?.container?.active && !r.busy) return 'free';
          const c = s?.sys.isActive() && s.children.list.find((o: any) => o.type === 'Container' && o.visible && o.list?.some((t: any) => labels.includes(t.text)));
          return c ? { x: c.x, y: c.y } : 'wait';
        }, labels);
        if (state === 'free') break;
        if (tries > 240) throw new Error(`${shot.file} ${size.name}: the room never came up`);
        if (typeof state === 'object') {
          const box = (await page.locator('canvas').boundingBox())!;
          await page.mouse.click(box.x + (state.x * box.width) / 1920, box.y + (state.y * box.height) / 1080);
          await sleep(1500);
        } else await sleep(500);
      }
      await sleep(1200);
      // A paged line turns with Speech advance on Manual, so no page turns by itself while the script looks at it.
      if (shot.paged) await page.evaluate((k) => localStorage.setItem(k, '1'), WAIT_KEY);
      await page.evaluate(async (cue) => {
        const { playCues } = await import('/src/client/ui/CuePlayer.ts' as string);
        const r = (window as any).__game.scene.getScene('Room');
        void playCues(r, r.registry.get("content"), [cue]).then(() => { (window as any).__closed = true; });
      }, shot.cue);
      await sleep(900); // the subtitle's portrait loads
      const first = await shown(page);
      if (!first.length) problems.push(`${shot.file} ${size.name}: nothing shown`);
      if (!first.includes(shot.lang === 'nl' ? nl.Skip : 'Skip')) problems.push(`${shot.file} ${size.name}: no Skip (${first.join(' | ')})`);
      if (first.some((x) => /go on|verder/i.test(x))) problems.push(`${shot.file} ${size.name}: a go-on tag shows`);
      if (shot.cue === WOOL) {
        const w = await frameWidth(page), max = size.name === '1920' ? 480 : 860;
        if (!(w && w < max / 2)) problems.push(`${shot.file} ${size.name}: the bubble does not wrap its words (${w} px wide)`);
      }
      await sharp(await page.screenshot()).webp({ quality: 82 }).toFile(`${OUT}/${shot.file}-${size.name}.webp`);
      if (shot.paged) {
        const of = (n: number) => first.find((x) => new RegExp(`^${n} of \\d+$`).test(x));
        const count = Number(of(1)?.split(' ').pop());
        if (!(count > 1)) problems.push(`${shot.file} ${size.name}: no "1 of n" (${first.join(' | ')})`);
        for (let n = 2; n <= count; n++) {
          const key = n % 2 ? 'ArrowLeft' : 'ArrowRight'; // either arrow goes on (rule 11)
          await page.keyboard.press(key);
          await sleep(300);
          const now = await shown(page);
          if (!now.includes(`${n} of ${count}`)) problems.push(`${shot.file} ${size.name}: ${key} did not turn to "${n} of ${count}" (${now.join(' | ')})`);
        }
        await page.keyboard.press('ArrowRight');
        const done = await page.waitForFunction(() => (window as any).__closed, undefined, { timeout: 3000 }).then(() => true, () => false);
        if (!done) problems.push(`${shot.file} ${size.name}: an arrow on the last page did not close it`);
      }
      if (shot.skip) {
        await page.keyboard.press('Enter');
        const done = await page.waitForFunction(() => (window as any).__closed, undefined, { timeout: 3000 }).then(() => true, () => false);
        if (!done) problems.push(`${shot.file} ${size.name}: Enter did not skip`);
      }
      console.log(`${shot.file}-${size.name}: ${first.join(' | ')}`);
      await context.close();
    }
  }
} finally {
  await browser.close();
}
if (problems.length) { console.log(problems.join('\n')); process.exit(1); }
console.log('speech: ok');
