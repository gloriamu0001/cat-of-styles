// Review fix round, lane C (2026-12-18): one screenshot per changed screen, at 1920x1080 and 844x390 (touch), for
// docs/reviews/review-fixes/index.html. Needs the dev server (the scripts reach the game through window.__game):
//   npx vite --port 5193 --strictPort, then node tests/e2e/fixesC.ts [base URL] [--only name,name]
import { mkdirSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright';
import type { Action, GameState } from '../../src/shared/content.ts';
import { apply, characterArea, newGame, topicsFor } from '../../src/shared/engine.ts';
import { corePath } from '../../src/shared/solver.ts';
import { loadContent } from '../../src/shared/validate.ts';

const args = process.argv.slice(2);
const opt = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const BASE = args.find((a) => /^https?:/.test(a)) ?? 'http://localhost:5193/';
const OUT = 'docs/reviews/review-fixes';
const ONLY = opt('--only')?.split(',');
const { pub } = loadContent();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const problems: string[] = [];
const T0 = Date.now();
const stamp = (s: GameState) => JSON.stringify({ ...s, actStartedAt: Object.fromEntries(Object.keys(s.actStartedAt).map((k) => [k, T0])) });
const path = corePath(pub);
/** The state after the first n core actions, then `more`. */
const after = (n: number, more: Partial<GameState> = {}): GameState => {
  let s = newGame(pub, 0, { sessionMinutes: 60 });
  for (const a of path.slice(0, n)) s = apply(pub, s, a, 0).state;
  return { ...s, ...more };
};
const indexOf = (f: (a: Action) => boolean) => path.findIndex(f);

const INIT = () => {
  const w = window as any;
  w.__css = (scene: any, x: number, y: number, page = false) => {
    const g = w.__game, cam = page && scene.sys.settings.key === 'Room' ? scene.cameras.getCamera('page') : scene.cameras.main;
    const c = g.canvas.getBoundingClientRect(), k = c.width / g.scale.gameSize.width;
    return { x: c.x + (cam.x + (x - cam.worldView.x) * cam.zoom) * k, y: c.y + (cam.y + (y - cam.worldView.y) * cam.zoom) * k };
  };
  w.__findText = (label: string, key?: string) => {
    for (const s of w.__game.scene.getScenes(true).filter((x: any) => !key || x.sys.settings.key === key)) {
      let hit: any;
      const walk = (list: any[]) => { for (const o of list) { if (o.type === 'Text' && o.visible !== false && o.text?.startsWith(label) && (!key || !hit || o.getBounds().centerY > hit.getBounds().centerY)) hit = o; if (o.list && o.visible !== false) walk(o.list); } };
      walk(s.children.list);
      if (hit) { const b = hit.getBounds(); let top = hit; while (top.parentContainer) top = top.parentContainer; return w.__css(s, b.centerX, b.centerY, top.depth >= 5); }
    }
    return undefined;
  };
};

type Size = { w: number; h: number; tag: string };
const SIZES: Size[] = [{ w: 1920, h: 1080, tag: 'desktop' }, { w: 844, h: 390, tag: 'phone' }];
let page!: Page;
let size!: Size;
const phone = () => size.h < 500;
const ev = <T,>(f: string, ...a: unknown[]): Promise<T> => page.evaluate(([code, a]) => new Function('g', 'a', code)((window as any).__game, a), [f, a] as const) as Promise<T>;
const until = async (code: string, what: string, ms = 30_000) => {
  for (let t = 0; t < ms; t += 200) { if (await ev<boolean>(code)) return; await sleep(200); }
  throw new Error(`timed out: ${what}`);
};
const roomFree = () => until("const r = g.scene.getScene('Room'); return !!(r?.sys.isActive() && !r.busy && r.relayer)", 'the room is free');
const tap = async (p: { x: number; y: number }) => { if (phone()) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); };
const shoot = async (name: string) => {
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: `${OUT}/${name}-${size.tag}.png` });
  console.log(`shot ${name}-${size.tag}`);
};
/** A room object's centre (by name, or a person's figure zone) in CSS px. */
const at = (name: string) => ev<{ x: number; y: number } | undefined>(`const r = g.scene.getScene('Room'); const o = r.children.list.find((x) => x.name === ${JSON.stringify(name)} && x.active);
  if (!o) return undefined; const b = o.getBounds(); return window.__css(r, b.centerX, b.centerY);`);

async function open(browser: Browser, save: GameState, opts: { steps?: boolean; wait?: boolean } = {}): Promise<void> {
  const context = await browser.newContext({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: phone() ? 2 : 1, ...(phone() ? { hasTouch: true, isMobile: true } : {}) });
  await context.addInitScript(INIT);
  await context.addInitScript(([s, tips, wait]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    localStorage.setItem('cat-of-styles:save:v1', s!);
    localStorage.setItem('cat-of-styles:firstuse', tips!);
    localStorage.setItem('cat-of-styles:lang', 'en');
    if (wait) localStorage.setItem('cat-of-styles:wait', '1');
  }, [stamp(save), JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', ...(opts.steps ? [] : ['steps']), 'talk-log']), opts.wait ? '1' : ''] as const);
  await context.route(/\.mp3(\?|$)/, (route) => route.abort());
  page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${size.tag}: ${e.message}`));
  await page.goto(BASE);
  await until("return !!g?.scene.getScene('Title')?.sys.isActive()", 'the title');
  await sleep(1200);
  await ev("g.scene.stop('Title'); g.scene.start('Room'); g.scene.run('Hud'); const r = g.scene.getScene('Room'); ");
  if (!opts.steps) await roomFree();
  await sleep(1500);
}
const close = () => page.context().close();
/** Plays `out` as if an action had just returned it (Room.enter with an arriving trip of no hops). */
const replyIn = (state: GameState, added: string[], events: string[] = []) =>
  ev(`const r = g.scene.getScene('Room'); r.arriving = { hops: [], out: { state: a[0], added: a[1], events: a[2], refused: false } };
      void r.enter(g.registry.get('content'));`, JSON.parse(stamp(state)), added, events);

const SCREENS: Record<string, (b: Browser) => Promise<void>> = {
  // M7, S13, S14: the hall with John and Poirot: Poirot clear of John, one "Emily's room" tag, John's name on hover or tap.
  async hall(b) {
    await open(b, after(indexOf((a) => a.type === 'topic' && a.line === 'JC1'), { area: 'A01', poirot: 'A01' }));
    const john = await at('person:john');
    if (!john) problems.push(`${size.tag} hall: no John`);
    else if (phone()) await page.touchscreen.tap(john.x, john.y - 60);
    else await page.mouse.move(john.x, john.y - 60);
    await sleep(350);
    await shoot('hall-names');
    await close();
  },
  // M6: the topic list beside the person clicked, after Poirot has stepped over (Cynthia by the left wall).
  async talk(b) {
    const k = indexOf((a) => a.type === 'topic' && a.speaker === 'cynthia');
    await open(b, after(k, { area: 'A05', poirot: 'A05' }));
    const c = await at('person:cynthia');
    if (!c) { problems.push(`${size.tag} talk: no Cynthia`); return close(); }
    await tap({ x: c.x, y: c.y - 40 });
    await until("return g.scene.getScene('Room').children.list.some((o) => o.type === 'Text' && /^Ask /.test(o.text))", 'the topic list', 20_000).catch((e) => problems.push(`${size.tag} talk: ${e.message}`));
    await sleep(700);
    await shoot('talk-list');
    await close();
  },
  // M4 and S11: a new find's card with the cat's line under the close-up (desktop) or in the bottom band (phone), then the passive notice.
  async find(b) {
    const s = after(0, { area: 'A09' });
    await open(b, s);
    const out = apply(pub, s, { type: 'use', item: 'E35', ability: 'squeeze' } as Action, 0);
    await replyIn(out.state, out.added, out.events);
    await sleep(1600);
    await shoot('card-caption');
    await page.keyboard.press('Escape');
    await sleep(700);
    await shoot('new-find-notice');
    await close();
  },
  // M5 and S14: Poirot's hint in the hall: × on the bubble, Clearer hint, clear of the door tags.
  async hint(b) {
    await open(b, after(indexOf((a) => a.type === 'topic' && a.line === 'JC1'), { area: 'A01', poirot: 'A01' }));
    await ev("g.scene.getScene('Hud').press('hint')");
    await sleep(1800);
    await shoot('hint-bubble');
    await close();
  },
  // M5: a line that waits (Speech advance: Manual) shows the continue mark; the sound memory ends with Replay and Go on at once.
  async memory(b) {
    const s = after(0, { area: 'A09' });
    await open(b, s, { wait: true });
    await replyIn(s, [], ['EV1']);
    await sleep(1500);
    await shoot('continue-mark');
    for (let i = 0; i < 4; i++) { await page.keyboard.press('Space'); await sleep(500); }
    await sleep(800);
    await shoot('memory-replay');
    await close();
  },
  // S8: the quick steps: Show, then the Menu step (one click opens the menu).
  async steps(b) {
    await open(b, after(indexOf((a) => a.type === 'topic' && a.line === 'JC1'), { area: 'A01', poirot: 'A01' }), { steps: true });
    await until("return !!window.__findText('1 of 5')", 'the steps');
    await sleep(600);
    for (let i = 0; i < 2; i++) { await page.keyboard.press('Space'); await sleep(400); }
    await shoot('steps-show');
    for (let i = 0; i < 2; i++) { await page.keyboard.press('Space'); await sleep(400); }
    await shoot('steps-menu');
    const menu = await ev<{ x: number; y: number }>(`const h = g.scene.getScene('Hud'), zs = [];
      const walk = (l) => { for (const o of l) { if (o.list) walk(o.list); else if (o.type === 'Zone' && o.input?.enabled && o.width < 1000) zs.push(o.getBounds()); } };
      walk(h.children.list); const z = zs.sort((p, q) => p.y - q.y || q.right - p.right)[0]; return window.__css(h, z.centerX, z.centerY);`);
    await tap(menu);
    await sleep(700);
    await shoot('steps-menu-opened');
    await close();
  },
  // S12: the map answers every click: a closed room, and the cat's own room.
  async map(b) {
    await open(b, after(0, { area: 'A09' }));
    await ev("g.scene.getScene('Hud').press('map')");
    await sleep(1200);
    await sleep(2000); // the sheet follows its picture
    // The cat's own room on the sheet (the map's labels are drawn on it, not texts the search can find).
    const [fx, fy] = phone() ? [735 / 1688, 152 / 780] : [800 / 1920, 302 / 1080];
    const here = await ev<{ x: number; y: number }>(`const c = g.canvas.getBoundingClientRect(); return { x: c.x + c.width * ${fx}, y: c.y + c.height * ${fy} };`);
    if (here) await tap(here); else problems.push(`${size.tag} map: no room label`);
    await sleep(300);
    await shoot('map-here');
    await page.keyboard.press('Escape');
    await sleep(500);
    await close();
  },
  // S12: a room that opens plays the standard key notice.
  async opened(b) {
    const k = indexOf((a) => a.type === 'topic' && a.line === 'JC1');
    const s = after(k, { area: 'A01', poirot: 'A01' });
    await open(b, s);
    const later = after(indexOf((a) => a.type === 'travel' && a.area === 'A05') - 1 > k ? indexOf((a) => a.type === 'travel' && a.area === 'A05') : k + 12, { area: 'A01', poirot: 'A01' });
    await replyIn(later, [], []);
    await sleep(900);
    await shoot('room-open-notice');
    await close();
  },
  // M7: a click on Alfred: the cat says he waves it away.
  async alfred(b) {
    // Before anyone has asked him anything: nothing to ask, nothing to show (Talk.ts).
    const there = (n: number) => { const room = characterArea(pub, after(n), 'alfred'); return room ? after(n, { area: room, poirot: room }) : undefined; };
    let n = 0;
    while (n < path.length && (!there(n) || topicsFor(pub, there(n)!, 'alfred').length)) n++;
    await open(b, there(n)!);
    const al = await at('person:alfred');
    if (!al) { problems.push(`${size.tag} alfred: not drawn`); return close(); }
    await tap({ x: al.x, y: al.y - 40 });
    await sleep(3200);
    await shoot('alfred-waves');
    await close();
  },
  // S16: Tab moves through the room; the focused thing has a gilt ring.
  async keys(b) {
    if (phone()) return;
    await open(b, after(indexOf((a) => a.type === 'topic' && a.line === 'JC1'), { area: 'A01', poirot: 'A01' }));
    for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); await sleep(120); }
    await sleep(300);
    await shoot('keyboard-focus');
    await close();
  },
  // S8: the Timeline's red legend on a phone.
  async timeline(b) {
    await open(b, after(path.length, { area: 'A01' }));
    await ev("g.scene.getScene('Hud').press('notebook')");
    await sleep(1000);
    let tab: { x: number; y: number } | undefined;
    for (let t = 0; t < 30_000 && !tab; t += 200) { tab = await ev("return window.__findText('Timeline')"); if (!tab) await sleep(200); } // the tabs follow the pictures
    if (!tab) { problems.push(`${size.tag} timeline: no tab`); return close(); }
    await tap(tab);
    await sleep(800);
    await shoot('timeline-legend');
    await close();
  },
  // M5: the reveal's lines wait with the continue mark under Speech advance: Manual.
  async reveal(b) {
    await open(b, after(path.length, { area: 'A01' }), { wait: true });
    await ev("g.scene.stop('Hud'); g.scene.stop('Room'); g.scene.start('Reveal');");
    await sleep(4000);
    await shoot('reveal-continue');
    await close();
  },
};

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM ?? '/usr/bin/google-chrome' });
for (size of SIZES) for (const [name, run] of Object.entries(SCREENS)) {
  if (ONLY && !ONLY.includes(name)) continue;
  try { await run(browser); } catch (e) { problems.push(`${size.tag} ${name}: ${(e as Error).message}`); await page?.context().close().catch(() => undefined); }
}
await browser.close();
console.log(problems.length ? `PROBLEMS:\n${problems.join('\n')}` : 'no problems');
