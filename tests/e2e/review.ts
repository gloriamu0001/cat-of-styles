// Stage 5 screenshot review (step 5.10): every screen at 1920x1080 and 844x390, in English, Dutch and Chinese, saved as
// .webp for docs/reviews/stage-5/index.html. Each screen also checks that no visible text is under this screen's minimum
// size or off the page, and the windows check that ×, Esc and a tap outside close them.
// Run: npx vite --port 5191 --strictPort, then
//   node tests/e2e/review.ts [base URL] [--out docs/reviews/stage-5/screens] [--only name,name] [--sets en-1920,en-844,nl-844,zh-844]
import { mkdirSync } from 'node:fs';
import { chromium, type Browser, type Page } from 'playwright';
import sharp from 'sharp';
import type { Cue, GameState } from '../../src/shared/content.ts';
import { apply, newGame } from '../../src/shared/engine.ts';
import { corePath } from '../../src/shared/solver.ts';
import { loadContent } from '../../src/shared/validate.ts';
import { STANDS } from '../../src/client/stands.ts';

const args = process.argv.slice(2);
const opt = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const BASE = args.find((a) => /^https?:/.test(a)) ?? 'http://localhost:5191/';
const OUT = opt('--out') ?? 'docs/reviews/stage-5/screens';
const ONLY = opt('--only')?.split(',');
const SETS = (opt('--sets') ?? 'en-1920,en-844,nl-844,zh-844').split(',');
const { pub } = loadContent();
const TIPS = JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps']);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const problems: string[] = [];

const stamp = (s: GameState) => JSON.stringify({ ...s, actStartedAt: Object.fromEntries(Object.keys(s.actStartedAt).map((k) => [k, Date.now()])) });
const early = (area: string, more: Partial<GameState> = {}) => stamp({ ...newGame(pub, 0, { sessionMinutes: 60 }), area, ...more });
let done = newGame(pub, 0, { sessionMinutes: 60 });
for (const a of corePath(pub)) done = apply(pub, done, a, 0).state;
/** Every core find, the night solved up to the accusation: for the notebook, the map, Who's who and Solve. */
const late = (area = 'A02') => stamp({ ...done, area, accusation: {} });

const LONG: Cue = { kind: 'cat', text: "Paper spills stand in two vases among a row of prim ornaments. Poirot set the whole row perfectly straight when he came in. You nudge a vase. Poirot catches it. 'Non, non. Order, mon chat!'" };
const DORCAS: Cue = { kind: 'speech', speaker: 'dorcas', text: "Her sleeping powders? Miss Cynthia made them up in June. When I tidied her drawer, the last Saturday in June, there were five in the box. She's taken two since, for she always tells me. The last was Sunday. That box ought not to be empty, sir." };

// In the page: the visible texts of the running scenes, with their size and box on the screen in game pixels of the page.
const INIT = () => {
  const w = window as any;
  const shown = (o: any): boolean => o.visible !== false && o.alpha > 0.01 && (!o.parentContainer || shown(o.parentContainer));
  const top = (o: any): any => (o.parentContainer ? top(o.parentContainer) : o);
  const scale = (o: any): number => (o.scaleY ?? 1) * (o.parentContainer ? scale(o.parentContainer) : 1);
  /** The camera that draws `o`: a room's page camera for things over the room. */
  w.__cam = (scene: any, o?: any) => (scene.sys.settings.key === 'Room' && (!o || top(o).depth >= 5) ? scene.cameras.getCamera('page') : scene.cameras.main);
  /** A point of `o`'s scene world as CSS pixels. */
  w.__css = (scene: any, x: number, y: number, o?: any) => {
    const g = w.__game, cam = w.__cam(scene, o), c = g.canvas.getBoundingClientRect(), k = c.width / g.scale.gameSize.width;
    return { x: c.x + (cam.x + (x - cam.worldView.x) * cam.zoom) * k, y: c.y + (cam.y + (y - cam.worldView.y) * cam.zoom) * k };
  };
  w.__texts = () => {
    const g = w.__game, out: any[] = [];
    for (const s of g.scene.getScenes(true)) {
      const walk = (list: any[]) => { for (const o of list) {
        if (o.list) { if (o.visible !== false) walk(o.list); continue; }
        if (o.type !== 'Text' || !o.text?.trim() || !shown(o)) continue;
        const b = o.getBounds(), cam = w.__cam(s, o), size = parseFloat(o.style.fontSize) * scale(o) * cam.zoom;
        const a = w.__css(s, b.x, b.y, o), z = w.__css(s, b.right, b.bottom, o);
        const masked = (x: any): boolean => !!x.mask || !!x.isCropped || !!x.filters?.external?.list?.length || (!!x.parentContainer && masked(x.parentContainer)); // a scrolling text runs past its box on purpose
        out.push({ scene: s.sys.settings.key, text: o.text, size, masked: masked(o), css: { x: a.x, y: a.y, r: z.x, b: z.y } });
      } };
      walk(s.children.list);
    }
    return out;
  };
  /** The CSS centre of the last visible text in `key` that is `label` or starts with it. */
  w.__find = (key: string, label: string) => {
    const s = w.__game?.scene.getScene(key);
    if (!s?.sys.isActive()) return undefined;
    let hit: any;
    const walk = (list: any[]) => { for (const o of list) {
      if (o.type === 'Text' && shown(o) && (o.text === label || o.text.startsWith(label))) hit = o;
      if (o.list && o.visible !== false) walk(o.list);
    } };
    walk(s.children.list);
    if (!hit) return undefined;
    const b = hit.getBounds();
    return w.__css(s, b.centerX, b.centerY, hit);
  };
};

type Set = { lang: string; w: number; h: number; tag: string };
let page!: Page;
let set: Set;
const ev = <T,>(f: string, ...a: unknown[]): Promise<T> => page.evaluate(([code, a]) => new Function('g', 'a', code)((window as any).__game, a), [f, a] as const) as Promise<T>;
const phone = () => Math.min(set.w, set.h) < 500;
const tap = async (p: { x: number; y: number }) => { if (phone()) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); };
const find = (key: string, label: string) => page.evaluate(([k, l]) => (window as any).__find(k, l), [key, label] as const) as Promise<{ x: number; y: number } | undefined>;
const waitText = async (key: string, label: string, ms = 30_000) => {
  for (let t = 0; t < ms; t += 150) { const at = await find(key, label); if (at) return at; await sleep(150); }
  throw new Error(`no "${label}" in ${key}`);
};
const tr = async (en: string) => ev<string>('return a[0] ? (a[0][a[1]] ?? a[1]) : a[1]', set.lang === 'en' ? null : DICT[set.lang], en);
const DICT: Record<string, Record<string, string>> = {
  nl: (await import('../../content/i18n/nl.json', { with: { type: 'json' } })).default,
  zh: (await import('../../content/i18n/zh.json', { with: { type: 'json' } })).default,
};
const active = (key: string) => ev<boolean>(`return !!g.scene.getScene(${JSON.stringify(key)})?.sys.isActive()`);
const until = async (code: string, what: string, ms = 60_000) => {
  for (let t = 0; t < ms; t += 200) { if (await ev<boolean>(code)) return; await sleep(200); }
  throw new Error(`timed out: ${what}`);
};
const roomFree = () => until("const r = g.scene.getScene('Room'); return r?.sys.isActive() && !r.busy && r.puppet?.drive && !r.puppet.drive.moving", 'the room is free');

/** Checks the texts on screen now: none under the minimum, none off the screen. */
async function checkTexts(name: string) {
  const UI = await page.evaluate(async () => (await import('/src/client/ui/styles.ts' as string)).UI) as { text: number };
  const all = await page.evaluate(() => (window as any).__texts()) as { scene: string; text: string; size: number; masked: boolean; css: { x: number; y: number; r: number; b: number } }[];
  const k = await ev<number>('const c = g.canvas.getBoundingClientRect(); return c.width / g.scale.gameSize.width');
  for (const t of all) {
    if (t.size < UI.text * k - 0.5 && t.size > 0) problems.push(`${set.tag} ${name}: "${t.text.slice(0, 40)}" at ${(t.size / k).toFixed(0)} game px, under ${UI.text}`);
    if (!t.masked && (t.css.x < -2 || t.css.y < -2 || t.css.r > set.w + 2 || t.css.b > set.h + 2)) problems.push(`${set.tag} ${name}: "${t.text.slice(0, 40)}" runs off the screen`);
  }
}
const shoot = async (name: string, check = true) => {
  if (check) await checkTexts(name);
  mkdirSync(OUT, { recursive: true });
  await sharp(await page.screenshot()).webp({ quality: 80 }).toFile(`${OUT}/${name}-${set.tag}.webp`);
  console.log(`shot ${name}-${set.tag}`);
};

async function load(browser: Browser, save?: string): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: set.w, height: set.h }, deviceScaleFactor: phone() ? 2 : 1, ...(phone() ? { hasTouch: true, isMobile: true } : {}) });
  await context.addInitScript(INIT);
  await context.addInitScript(([s, tips, l]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.clear();
    if (s) localStorage.setItem('cat-of-styles:save:v1', s);
    localStorage.setItem('cat-of-styles:firstuse', tips!);
    localStorage.setItem('cat-of-styles:lang', l!);
    localStorage.setItem('cat-of-styles:wait', '1'); // lines wait for a tap, so a paged line stays put for its shot
  }, [save ?? '', TIPS, set.lang]);
  await context.route(/\.mp3(\?|$)/, (route) => route.abort());
  page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${set.tag}: ${e.message}`));
  await page.goto(BASE);
  await until("return !!g?.scene.getScene('Title')?.sys.isActive()", 'the title');
  await sleep(1500);
  return page;
}
/** Into the room from the title, the way solve.ts does it. */
async function room(browser: Browser, save: string) {
  await load(browser, save);
  await ev("g.scene.stop('Title'); g.scene.start('Room'); g.scene.run('Hud');");
  await roomFree();
  await sleep(1200);
}
const press = (b: string) => ev<void>(`g.scene.getScene('Hud').press(${JSON.stringify(b)})`);
const panelOpen = () => active('Panel');

/** ×, Esc and a tap outside each close the window that `open` opens; reports which fail. */
async function closes(name: string, open: () => Promise<void>, isOpen: () => Promise<boolean>) {
  const ways: [string, () => Promise<void>][] = [
    ['×', async () => {
      const at = await ev<{ x: number; y: number }>(`
        let hit; const walk = (s, l) => { for (const o of l) { if (o.texture?.key?.startsWith?.('ui:close') && o.parentContainer?.visible !== false) hit = [s, o.parentContainer]; if (o.list) walk(s, o.list); } };
        for (const s of g.scene.getScenes(true)) walk(s, s.children.list);
        const [s, c] = hit; const m = c.getWorldTransformMatrix(); return window.__css(s, m.tx, m.ty, c);`);
      await tap(at);
    }],
    ['Esc', () => page.keyboard.press('Escape')],
    ['a tap outside', () => tap({ x: 4, y: set.h - 4 })],
  ];
  for (const [how, act] of ways) {
    await open();
    await sleep(600);
    await act();
    await sleep(700);
    if (await isOpen()) { problems.push(`${set.tag} ${name}: ${how} did not close it`); await page.keyboard.press('Escape'); await sleep(500); }
  }
}

const SCREENS: Record<string, (b: Browser) => Promise<void>> = {
  async title(b) {
    await load(b);
    await shoot('title-nosave');
    await tap(await waitText('Title', await tr('New game')));
    await until("return g.scene.getScene('Opening').sys.isActive()", 'the opening');
    for (let i = 0; i < 40; i++) {
      if (await ev<boolean>("return g.scene.getScene('Opening').children.list.some((o) => o.list?.some((i) => i.texture?.key === 'images/film/break-in-last.png'))")) break;
      await page.keyboard.press('Space');
      await sleep(500);
    }
    await sleep(1200);
    await shoot('opening');
    await page.context().close();
    await load(b, early('A01'));
    await shoot('title-save');
    await page.context().close();
  },
  async room(b) {
    await room(b, early('A02', { hintsUsed: ['bottle:soft', 'bottle:firm'] }));
    await shoot('room');
    // The folded menu pill (the word on desktop, the icon alone on a phone): the top-right zone in the Hud.
    await tap(await ev<{ x: number; y: number }>(`const h = g.scene.getScene('Hud'), zs = [];
      const walk = (l) => { for (const o of l) { if (o.list) walk(o.list); else if (o.type === 'Zone' && o.input?.enabled) zs.push(o.getBounds()); } };
      walk(h.children.list);
      const b = zs.sort((p, q) => p.y - q.y || q.right - p.right)[0];
      return window.__css(h, b.centerX, b.centerY)`));
    await sleep(500);
    await shoot('room-menu');
    await tap({ x: set.w / 2, y: set.h * 0.75 });
    await sleep(500);
    if (await find('Hud', await tr('Notebook'))) problems.push(`${set.tag} room-menu: a tap outside did not fold the menu`);
    // The step row while the cat goes to the wash-stand (E14), then the card, then New find.
    const stand = await ev<{ x: number; y: number }>("const r = g.scene.getScene('Room'); return window.__css(r, 1185 + 72, 478 + 36, { depth: 0 })");
    await tap(stand);
    await until("return g.scene.getScene('Room').children.list.some((o) => o.type === 'Container' && o.depth >= 14 && o.depth < 15)", 'the step row', 20_000);
    await sleep(250);
    await shoot('steps');
    await until('return !!globalThis.__cat?.card', 'the evidence card', 30_000);
    await sleep(800);
    await shoot('room-card');
    await page.keyboard.press('Escape');
    await sleep(700);
    await shoot('newfind');
    await page.context().close();
  },
  async talk(b) {
    await room(b, early('A07', { notebook: [...newGame(pub, 0, { sessionMinutes: 60 }).notebook, 'DO3', 'E13'] }));
    const feet = STANDS.A07.dorcas;
    await tap(await ev("const r = g.scene.getScene('Room'); return window.__css(r, a[0], a[1], { depth: 0 })", feet.x, feet.y - 200));
    await until("return g.scene.getScene('Room').children.list.some((o) => o.depth === 21 && o.type === 'Text')", 'the talk list');
    await sleep(400);
    await shoot('talk');
    await page.context().close();
  },
  async speech(b) {
    await room(b, early('A02'));
    for (const [name, cue] of [['bubble', LONG], ['subtitle', DORCAS]] as const) {
      void page.evaluate(async (cue) => {
        const { playCues } = await import('/src/client/ui/CuePlayer.ts' as string);
        const r = (window as any).__game.scene.getScene('Room');
        await playCues(r, r.registry.get('content'), [cue]);
      }, cue as Cue).catch(() => undefined);
      await sleep(1200);
      await shoot(name);
      for (let i = 0; i < 12 && (await ev<boolean>("return g.scene.getScene('Room').children.list.some((o) => o.depth === 30)")); i++) { await page.keyboard.press('Space'); await sleep(300); }
      await sleep(500);
    }
    await page.context().close();
  },
  async hint(b) {
    await room(b, early('A02'));
    await press('hint');
    await waitText('Room', await tr('Clearer hint?'));
    await sleep(500);
    await shoot('hint');
    await page.context().close();
  },
  async notebook(b) {
    await room(b, late());
    await press('notebook');
    await until("return !!globalThis.__cat?.notebook", 'the notebook');
    await sleep(1500);
    await shoot('notebook-evidence');
    await tap(await waitText('Panel', await tr('Conversations')));
    await sleep(800);
    await shoot('notebook-conversations');
    // A person's page: the first portrait row's name.
    const person = pub.characters.find((c) => c.id === 'poirot')!; // the first row
    const at = await find('Panel', await tr(person.name));
    // Tap the row near its right end: on a phone the canvas is wider than the page, so this checks the scroller's hit test.
    const end = at && await ev<{ x: number; y: number } | undefined>(`const p = g.scene.getScene('Panel'), zs = [];
      const walk = (l) => { for (const o of l) { if (o.list) { if (o.visible !== false) walk(o.list); } else if (o.input?.enabled && o.visible !== false) zs.push(o.getBounds()); } };
      walk(p.children.list);
      const { x, y } = a[0], has = (b) => { const t = window.__css(p, b.left, b.top), z = window.__css(p, b.right, b.bottom); return t.x <= x && z.x >= x && t.y <= y && z.y >= y; };
      const z = zs.filter(has).sort((m, n) => m.width * m.height - n.width * n.height)[0]; // the row, not the window
      return z && window.__css(p, z.right - 12, z.centerY)`, at);
    if (at && !end) problems.push(`${set.tag} notebook: no row under "${person.name}"`);
    if (end) { await tap(end); await sleep(800); if (!(await ev<boolean>('return !!globalThis.__cat?.notebook?.person'))) problems.push(`${set.tag} notebook: a tap near the right end of a row did not open the page`); }
    if (at) { if (!end) await tap(at); await sleep(800); await shoot('notebook-person'); await tap(await waitText('Panel', await tr('Conversations'))); await sleep(500); }
    await tap(await waitText('Panel', await tr('Timeline')));
    await sleep(800);
    await shoot('notebook-timeline');
    await tap(await waitText('Panel', await tr('Evidence')));
    await sleep(800);
    const item = pub.evidence.find((e) => e.id === 'E14')!;
    await ev(`const p = g.scene.getScene('Panel'); p.busy = true; import('/src/client/ui/Card.ts').then(async (m) => { const { getState } = await import('/src/client/api.ts'); const { state } = await getState(); await m.evidenceCard(p, g.registry.get('content'), state, 'E14'); p.busy = false; });`);
    void item;
    await sleep(1800);
    await shoot('evidence-card');
    await page.keyboard.press('Escape');
    await sleep(700);
    if (!(await panelOpen())) problems.push(`${set.tag} evidence-card: Esc closed the notebook too`);
    await page.keyboard.press('Escape');
    await sleep(700);
    await closes('notebook', () => press('notebook'), panelOpen);
    await page.context().close();
  },
  async map(b) {
    await room(b, late('A05'));
    await press('map');
    await sleep(2000);
    await shoot('map');
    await page.keyboard.press('Escape');
    await sleep(600);
    await closes('map', () => press('map'), panelOpen);
    await press('suspects');
    await sleep(2000);
    await shoot('suspects');
    await page.keyboard.press('Escape');
    await sleep(600);
    await closes('suspects', () => press('suspects'), panelOpen);
    await page.context().close();
  },
  async settings(b) {
    await room(b, early('A02'));
    await press('settings');
    await sleep(1000);
    await shoot('settings');
    await page.keyboard.press('Escape');
    await sleep(600);
    await closes('settings', () => press('settings'), panelOpen);
    await page.context().close();
  },
  async solve(b) {
    await room(b, late());
    const launch = async () => {
      await ev("g.scene.pause('Room'); g.scene.run('Case', { from: 'Room' });");
      await until("return g.scene.getScene('Case').sys.isActive()", 'Make your case');
      await sleep(800);
    };
    const caseOpen = () => active('Case');
    await closes('case', launch, caseOpen);
    await ev("g.scene.isPaused('Room') && g.scene.resume('Room')");
    await launch();
    const onCase = (code: string) => ev(`const c = g.scene.getScene('Case'); ${code}`);
    await onCase("c.who = ['alfred', 'evie']; c.refresh.forEach((r) => r());");
    await sleep(300);
    await shoot('case-who');
    await onCase("c.step = 1; c.picks.how = 'c'; c.draw();");
    await sleep(300);
    await shoot('case-how');
    await onCase("c.step = 2; c.picks.why = 'c'; c.draw();");
    await sleep(300);
    await shoot('case-why');
    await onCase('void c.next();');
    await sleep(2000);
    await shoot('verdict');
    await ev("for (const x of g.scene.getScenes(false)) { const k = x.sys.settings.key; if (k !== 'Hud' && (x.sys.isActive() || x.sys.isPaused())) g.scene.stop(k); } g.scene.start('Reveal');");
    const box = (await page.locator('canvas').boundingBox())!;
    for (let i = 0; i < 200 && !(await ev<boolean>("return g.scene.getScene('Reveal').step === 1")); i++) { await tap({ x: box.x + box.width / 2, y: box.y + box.height * 0.3 }); await sleep(150); }
    await sleep(1500);
    await shoot('reveal');
    await page.context().close();
  },
};

const browser = process.env.PW_CHROMIUM ? await chromium.launch({ executablePath: process.env.PW_CHROMIUM }) : await chromium.launch({ channel: 'chrome' });
try {
  for (const s of SETS) {
    const [lang, w] = s.split('-');
    set = w === '1920' ? { lang, w: 1920, h: 1080, tag: s } : { lang, w: 844, h: 390, tag: s };
    for (const [name, run] of Object.entries(SCREENS)) {
      if (ONLY && !ONLY.includes(name)) continue;
      await run(browser).catch(async (e) => {
        problems.push(`${set.tag} ${name}: ${String(e).split('\n')[0]}`);
        await page?.screenshot({ path: `${OUT}/failed-${name}-${set.tag}.png` }).catch(() => undefined);
        await page?.context().close().catch(() => undefined);
      });
    }
  }
  if (!ONLY || ONLY.includes('portrait')) { // the turn-the-phone card
    set = { lang: 'en', w: 390, h: 844, tag: 'en-390x844' };
    await load(browser);
    await shoot('portrait', false);
    for (const lang of ['nl', 'zh']) {
      await page.evaluate((l) => { localStorage.setItem('cat-of-styles:lang', l); }, lang);
      await page.reload();
      await sleep(2500);
      set = { ...set, tag: `${lang}-390x844` };
      await shoot('portrait', false);
    }
    await page.context().close();
  }
} finally {
  await browser.close();
}
console.log(problems.length ? `review: ${problems.length} problems\n${[...new Set(problems)].join('\n')}` : 'review: ok');
process.exit(problems.length ? 1 : 0);
