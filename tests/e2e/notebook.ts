// The Notebook and the Evidence card (step 5.7) in a running dev server: opens the notebook from the menu, checks its title
// and its three cards, opens an evidence card over it, and closes each window with Esc, × and a click outside.
// Run: npx vite --port 5184 --strictPort, then node tests/e2e/notebook.ts [base URL, default http://localhost:5184/]
// (a dev server: the check reads the dev-only window.__cat). PW_CHROMIUM=<path> picks the browser, else installed Chrome.
import { chromium, type Page } from 'playwright';

const BASE = process.argv[2] ?? 'http://localhost:5184/';
const NOTEBOOK = ['JC1', 'E36', 'E01', 'DO3', 'DO5', 'MA3', 'E05', 'E11', 'E14'];
const problems: string[] = [];
const check = (ok: boolean, what: string) => { if (!ok) problems.push(what); };

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : { channel: 'chrome' });
const page: Page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
const at = (x: number, y: number) => page.mouse.click(x, y); // the canvas fills a 1920 by 1080 page
const wait = (ms: number) => page.waitForTimeout(ms);
const seen = () => page.evaluate(() => {
  const cat = (globalThis as { __cat?: { notebook?: { title?: string; card?: string }; card?: string } }).__cat;
  return { title: cat?.notebook?.title, card: cat?.notebook?.card, item: cat?.card };
});
/** Until `test` holds, or 20 s (a headless browser draws slowly). */
const until = async (test: (s: Awaited<ReturnType<typeof seen>>) => boolean) => {
  for (let i = 0; i < 100; i++) { if (test(await seen())) return true; await wait(200); }
  return false;
};
const tabs = async (n: number) => { for (let i = 0; i < n; i++) await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); };
const openNotebook = async () => {
  await at(1820, 56); // the folded menu
  await wait(1000);
  await at(1120, 56); // Notebook, the first item of the open menu
  return until((s) => s.title === 'Notebook');
};

try {
  await page.goto(BASE);
  await page.evaluate(async ([notebook, engine, api]) => {
    const { newGame } = await import(engine); // the game's own modules, from the dev server
    const { getContent, SAVE_KEY } = await import(api);
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...newGame(await getContent(), Date.now()), notebook }));
    localStorage.setItem('cat-of-styles:lang', 'en');
    localStorage.setItem('cat-of-styles:firstuse', JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps'])); // no how-to line or quick steps over the menu
  }, [NOTEBOOK, '/src/shared/engine.ts', '/src/client/api.ts'] as const);
  await page.reload();
  await wait(3000);
  const go = await page.waitForFunction(() => { // the title's Continue
    const s = (window as any).__game?.scene.getScene('Title');
    const c = s?.sys.isActive() && s.children.list.find((o: any) => o.type === 'Container' && o.list?.some((t: any) => t.text === 'Continue'));
    return c ? { x: c.x, y: c.y } : false;
  }, undefined, { timeout: 60_000 }).then((h) => h.jsonValue() as Promise<{ x: number; y: number }>);
  await at(go.x, go.y);
  await wait(5000);

  check(await openNotebook(), 'the notebook did not open with the title "Notebook"');
  check((await seen()).card === 'evidence', 'the notebook did not open on Evidence');
  await tabs(3); // ×, then the tabs in order: Evidence, Conversations, Timeline
  check(await until((s) => s.card === 'conversations'), 'Tab and Enter did not open Conversations');
  await tabs(4);
  check(await until((s) => s.card === 'timeline'), 'Tab and Enter did not open Timeline');
  await page.keyboard.press('Escape');
  check(await until((s) => !s.title), 'Esc did not close the notebook');

  await wait(1500);
  check(await openNotebook(), 'the notebook did not open again');
  await tabs(2);
  check(await until((s) => s.card === 'evidence'), 'Tab and Enter did not open Evidence');
  await tabs(5); // the first found item: E36, John's winter drawer
  check(await until((s) => !!s.item), 'Enter on an item did not open its evidence card');
  check((await seen()).item === "John's winter drawer", `the card shows "${(await seen()).item}", not "John's winter drawer"`);
  await page.keyboard.press('Escape');
  check(await until((s) => !s.item), 'Esc did not close the evidence card');
  check((await seen()).title === 'Notebook', 'Esc on the card also closed the notebook');
  await wait(500);
  await at(1726, 110); // the notebook's × on its frame corner
  check(await until((s) => !s.title), '× did not close the notebook');

  await wait(1500);
  check(await openNotebook(), 'the notebook did not open a third time');
  await at(80, 1000); // the scrim, outside the window: the first click folds the open menu (Hud), the second closes
  await wait(800);
  await at(80, 1000);
  check(await until((s) => !s.title), 'a click outside did not close the notebook');
} catch (e) {
  problems.push(String(e));
} finally {
  await browser.close();
}
console.log(problems.length ? `notebook: FAIL\n- ${problems.join('\n- ')}` : 'notebook: ok');
process.exit(problems.length ? 1 : 0);
