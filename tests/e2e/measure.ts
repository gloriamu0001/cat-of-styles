// Baseline measurements of the built game (plan stage 0): frame rate and cat walk speed per room, five click timings,
// first-room-playable time from a save (unthrottled and on Fast 4G), and one scene.restart() in A02. Writes docs/reviews/baseline.json.
// Run: node tests/e2e/measure.ts                  (builds first; headless; all measures)
//      node tests/e2e/measure.ts --headed         (a visible browser: walk speed in A07, A09 and A02 only; merged into the json as "headed")
//      add --no-build to reuse dist/; --out <file> writes there instead (a later stage's numbers beside the baseline);
//      PW_CHROMIUM=<path> picks the browser binary, else Playwright's, else the installed Chrome.
//
// The game exposes nothing in a production build, so this script copies dist/ to a temp folder and adds one statement to the
// copied bundle: the game's own preBoot callback also sets window.__game. Nothing under src/ or dist/ changes.
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import type { Action, GameState, PublicContent } from '../../src/shared/content.ts';
import { actions, apply, newGame, waiting } from '../../src/shared/engine.ts';
import { corePath } from '../../src/shared/solver.ts';
import { loadContent } from '../../src/shared/validate.ts';
import { ROOMS } from '../../src/client/rooms.ts';
import { WALKS } from '../../src/client/walk/index.ts';
import { STANDS } from '../../src/client/stands.ts';

const args = process.argv.slice(2);
const HEADED = args.includes('--headed');
const PORT = 4174;
const BASE = `http://localhost:${PORT}/`;
const OUT = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'docs/reviews/baseline.json';
const ROOM_IDS = ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08', 'A09', 'A10'];
const ITEMS = [{ item: 'E14', area: 'A02' }, { item: 'E05', area: 'A02' }, { item: 'E07', area: 'A02' }, { item: 'E31', area: 'A07' }, { item: 'E35', area: 'A09' }];
/** Chrome DevTools' "Fast 4G" preset (front_end/core/sdk/NetworkManager.ts): 9 Mbps down, 1.5 Mbps up, each x 0.9; 60 ms x 2.75 latency. */
const FAST_4G = { offline: false, downloadThroughput: (9e6 / 8) * 0.9, uploadThroughput: (1.5e6 / 8) * 0.9, latency: 60 * 2.75 };
const FLOOR_CLICK_Y = 1065; // below every person (feet at y 880), clear of the "Go up" button (y 930 to 1050) and of the menu bar
// Copied, not imported: api.ts and firstUse.ts load JSON and Phaser, which Node cannot. Keep in step with them.
const SAVE_KEY = 'cat-of-styles:save:v1'; // src/client/api.ts
const FIRST_USE_KEY = 'cat-of-styles:firstuse'; // src/client/firstUse.ts
/** nextScene in src/client/roomScreen.ts, which now imports api.ts. */
const nextScene = (pub: PublicContent, s: GameState): string | undefined =>
  actions(pub, s, { coreOnly: true }).flatMap((a) => (a.type === 'overhear' && !s.notebook.includes(a.scene) ? [a.scene] : []))[0];
const ALL_TIPS = JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps']); // no how-to-play line interrupts a measure

// ---- States, from the game's own engine and its core path -------------------------------------------------------------
const { pub } = loadContent() as { pub: PublicContent };
const path = corePath(pub);
/** Plays every overheard scene the room would start by itself, so the room is free when it opens. */
const settle = (s: GameState) => { for (let id; (id = nextScene(pub, s)); ) s = apply(pub, s, { type: 'overhear', scene: id }, 0).state; return s; };
const arrivals = new Map<string, GameState>(); // the core path's state on its first arrival in each room
const before = new Map<string, GameState>(); // the state just before the first use of each item
let late: GameState | undefined; // the first act 4 state with a call waiting ("Someone is upstairs. [Go up]")
{
  let s = newGame(pub, 0, { sessionMinutes: 60 });
  arrivals.set(s.area, s);
  for (const a of path as Action[]) {
    if (a.type === 'use' && !before.has(a.item)) before.set(a.item, s);
    s = apply(pub, s, a, 0).state;
    if (!arrivals.has(s.area)) arrivals.set(s.area, s);
    if (!late && s.act === 4 && waiting(pub, s)) late = s;
  }
  if (!late) throw new Error('no act 4 call on the core path');
}
/** A room off the core path (A03) opens from a new game moved there. */
const stateIn = (area: string) => arrivals.get(area) ?? { ...newGame(pub, 0, { sessionMinutes: 60 }), area };
/** The save as the browser stores it, its act started now so no act clock runs out mid-measure. */
const saveOf = (s: GameState) => JSON.stringify({ ...s, actStartedAt: Object.fromEntries(Object.keys(s.actStartedAt).map((k) => [k, Date.now()])) });

/** A floor click about 600 px from the cat's start, away from every hotspot (finger reach 60) on the click line. */
function floorTarget(area: string, catX: number): number {
  const xs = WALKS[area].grid.rows.flatMap((r) => (r.y >= FLOOR_CLICK_Y && r.y - r.h < FLOOR_CLICK_Y ? [...r.cells].flatMap((c, k) => (c === '.' ? [k * r.w + r.w / 2] : [])) : []));
  const f = { left: Math.min(...xs), right: Math.max(...xs) }; // the walkable cells on the click line
  const clear = (x: number) => ROOMS[area].hotspots.every((h) => x < h.x - 70 || x > h.x + h.w + 70 || FLOOR_CLICK_Y > h.y + h.h + 70);
  const want = catX + 600 <= f.right - 20 ? catX + 600 : catX - 600;
  for (let d = 0; d < 400; d += 10) for (const x of [want - d, want + d]) if (x > f.left + 20 && x < f.right - 20 && clear(x)) return x;
  throw new Error(`no clear floor click in ${area}`);
}

// ---- Build, the hooked copy, the server ---------------------------------------------------------------------------
if (!args.includes('--no-build')) execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
const served = mkdtempSync(join(tmpdir(), 'measure-dist-'));
cpSync('dist', served, { recursive: true });
const js = readdirSync(join(served, 'assets')).filter((f) => f.endsWith('.js'));
let hooked = 0;
for (const f of js) {
  const file = join(served, 'assets', f);
  const text = readFileSync(file, 'utf8');
  const next = text.replace(/preBoot:(\w+)=>\{/, (_m, g) => `preBoot:${g}=>{window.__game=${g};`);
  if (next !== text) { writeFileSync(file, next); hooked++; }
}
if (hooked !== 1) throw new Error(`expected one preBoot callback in the bundle, found ${hooked}`);
const server = spawn('npx', ['vite', 'preview', '--outDir', served, '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true });

// ---- Page helpers (run inside the browser) ------------------------------------------------------------------------
type Frame = { t: number; d: number; raw: number; x: number | null; st?: string; busy: boolean; active: boolean; prompt: boolean; card: boolean; u: number; focus: boolean };

async function launch(): Promise<Browser> {
  const opts = { headless: !HEADED };
  if (process.env.PW_CHROMIUM) return chromium.launch({ ...opts, executablePath: process.env.PW_CHROMIUM });
  try { return await chromium.launch(opts); } catch { return chromium.launch({ ...opts, channel: 'chrome' }); }
}

async function open(browser: Browser, save: string | undefined, throttle?: typeof FAST_4G): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await context.addInitScript(([k, v, fk, fv]) => { if (v) localStorage.setItem(k!, v); localStorage.setItem(fk!, fv!); }, [SAVE_KEY, save, FIRST_USE_KEY, ALL_TIPS]);
  const page = await context.newPage();
  if (throttle) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', throttle);
  }
  return { context, page };
}

/** Design point (1920 by 1080 stage) to page point. */
async function toPage(page: Page, x: number, y: number) {
  const b = (await page.locator('canvas').boundingBox())!;
  return { x: b.x + (x / 1920) * b.width, y: b.y + (y / 1080) * b.height };
}
async function clickAt(page: Page, x: number, y: number) { const p = await toPage(page, x, y); await page.mouse.click(p.x, p.y); }

/** Waits for a button labelled `label` in scene `key`; returns its design point. */
async function buttonAt(page: Page, key: string, label: string, timeout = 60_000): Promise<{ x: number; y: number }> {
  const h = await page.waitForFunction(([k, l]) => {
    const s = (window as any).__game?.scene.getScene(k);
    if (!s?.sys.isActive()) return false;
    const c = s.children.list.find((o: any) => o.type === 'Container' && o.list?.some((t: any) => t.type === 'Text' && t.text === l));
    return c ? { x: c.x, y: c.y } : false;
  }, [key, label], { timeout, polling: 'raf' });
  return h.jsonValue() as Promise<{ x: number; y: number }>;
}

/** The room is drawn and the cat stands in it. Returns ms since navigation start. */
const roomReady = (page: Page, free = true, timeout = 60_000) => page.waitForFunction((free) => {
  const r = (window as any).__game?.scene.getScene('Room');
  return !!r && r.sys.isActive() && r.puppet?.container?.active && (!free || !r.busy) && performance.now();
}, free, { timeout, polling: 'raf' }).then((h) => h.jsonValue() as Promise<number>);

/** Title, "Continue", and the room: what a returning player does. */
async function enterRoom(page: Page, free = true): Promise<{ title: number; playable: number }> {
  await page.goto(BASE);
  const go = await buttonAt(page, 'Title', 'Continue');
  const title = await page.evaluate(() => performance.now());
  await clickAt(page, go.x, go.y);
  return { title, playable: await roomReady(page, free) };
}

/** A recorder of every game step: time, Phaser's delta, the cat, the room's busy flag, a prompt or a card on screen. */
const record = (page: Page) => page.evaluate(() => {
  const g = (window as any).__game;
  const room = g.scene.getScene('Room');
  const rec = (window as any).__rec = { frames: [] as any[], updates: 0, clicks: [] as number[] };
  room.events.on('update', () => rec.updates++);
  // The card: Scrim.ts dims at 0.62 under Card.ts's window (depth 35). No build since stage 2.8 shows the ability prompt.
  g.events.on('poststep', () => {
    const p = room.puppet;
    const kids: any[] = room.sys.isActive() ? room.children.list : [];
    const dim = (a: number, depth: number) => kids.some((o) => o.type === 'Rectangle' && o.depth === depth && Math.abs(o.fillAlpha - a) < 0.01);
    rec.frames.push({ t: performance.now(), d: g.loop.delta, raw: g.loop.rawDelta, x: p?.container?.active ? p.container.x : null, st: p?.state, busy: room.busy, active: room.sys.isActive(), prompt: dim(0.35, 20), card: dim(0.62, 35), u: rec.updates, focus: g.loop.inFocus });
  });
  addEventListener('pointerup', (e) => rec.clicks.push(e.timeStamp), true);
});
const frames = (page: Page, from = 0): Promise<Frame[]> => page.evaluate((from) => (window as any).__rec.frames.filter((f: any) => f.t >= from), from);
const now = (page: Page): Promise<number> => page.evaluate(() => performance.now());
const lastClick = (page: Page): Promise<number> => page.evaluate(() => (window as any).__rec.clicks.at(-1));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

function frameStats(fs: Frame[]) {
  const dt = fs.slice(1).map((f, i) => f.t - fs[i].t).sort((a, b) => a - b);
  const span = fs.at(-1)!.t - fs[0].t;
  const p99 = dt[Math.min(dt.length - 1, Math.floor(dt.length * 0.99))];
  return { fps: round(dt.length / (span / 1000)), worst1pctMs: round(p99), maxMs: round(dt.at(-1)!), frames: dt.length };
}

/** Clicks the floor ~600 px from the cat (or at `at`) and follows the walk to its end. */
async function walkSpeed(page: Page, area: string, at?: { x: number; y: number }): Promise<Record<string, any>> {
  const x0 = await page.evaluate(() => (window as any).__game.scene.getScene('Room').puppet.container.x);
  const target = at?.x ?? floorTarget(area, x0);
  const y = at?.y ?? FLOOR_CLICK_Y;
  const t0 = await now(page);
  const hits = await (async () => { const p = await toPage(page, target, y); await page.mouse.move(p.x, p.y); return page.evaluate(() => { const r = (window as any).__game.scene.getScene('Room'); return r.input.hitTestPointer(r.input.activePointer).map((o: any) => o.type + (o.texture?.key ? ':' + o.texture.key : '')); }); })();
  await clickAt(page, target, y);
  const limit = Date.now() + (Math.abs(target - x0) / 320) * 1000 * 8 + 3000; // 320 px/s, stage 0's walk: a generous limit
  let fs: Frame[] = [];
  while (Date.now() < limit) {
    await sleep(250);
    fs = await frames(page, t0);
    const xs = fs.filter((f) => f.x !== null);
    if (xs.length && Math.abs(xs.at(-1)!.x! - target) < 0.5) break;
  }
  const moving = fs.filter((f, i) => i > 0 && f.x !== null && fs[i - 1].x !== null && f.x !== fs[i - 1].x);
  const base = { area, from: round(x0), to: target, clickHits: hits, busyAtClick: fs[0]?.busy ?? null };
  if (moving.length < 2) return { ...base, moved: false, pxPerSec: 0 };
  const first = fs[fs.indexOf(moving[0]) - 1];
  const last = moving.at(-1)!;
  const dist = Math.abs(last.x! - first.x!);
  const real = (last.t - first.t) / 1000;
  const inWalk = fs.slice(fs.indexOf(first) + 1, fs.indexOf(last) + 1);
  const sumDelta = inWalk.reduce((n, f) => n + f.d, 0) / 1000;
  const updatesPerStep = (last.u - first.u) / inWalk.length;
  return {
    ...base, moved: true, arrived: Math.abs(last.x! - target) < 0.5, distance: round(dist), seconds: round(real, 3),
    pxPerSec: round(dist / real), meanDeltaMs: round((sumDelta * 1000) / inWalk.length, 2), meanFrameMs: round((real * 1000) / inWalk.length, 2),
    deltaToRealRatio: round(sumDelta / real, 3), roomUpdatesPerStep: round(updatesPerStep, 2), inFocusAll: inWalk.every((f) => f.focus),
    walkFrames: frameStats([first, ...inWalk]),
  };
}

// ---- The measures ---------------------------------------------------------------------------------------------------
let browser: Browser | undefined;
const result: Record<string, unknown> = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
try {
  for (let i = 0; ; i++) {
    if (await fetch(BASE).then((r) => r.ok, () => false)) break;
    if (i >= 100) throw new Error(`no answer from ${BASE} after 20 s`);
    await sleep(200);
  }
  browser = await launch();
  const env = { browser: `${browser.browserType().name()} ${browser.version()}`, headed: HEADED, viewport: '1920x1080', date: new Date().toISOString() };

  const roomRun = async (area: string, state: GameState, opts: { settle?: boolean } = {}) => {
    const s = opts.settle === false ? state : settle(state);
    const { context, page } = await open(browser!, saveOf({ ...s, area }));
    try {
      await enterRoom(page, opts.settle !== false);
      await record(page);
      await sleep(3000);
      const idle = frameStats(await frames(page));
      const walk = await walkSpeed(page, area);
      return { idle, walk, pendingScene: nextScene(pub, { ...s, area }) ?? null };
    } finally { await context.close(); }
  };

  if (HEADED) {
    const headed: Record<string, unknown> = { env };
    for (const area of ['A07', 'A09', 'A02']) {
      headed[area] = await roomRun(area, stateIn(area));
      console.log(area, JSON.stringify(headed[area]));
    }
    result.headed = headed;
  } else {
    result.env = env;
    // Frame rate and walk speed per room, from the core path's first arrival there (its overheard scene played).
    const rooms: Record<string, unknown> = {};
    for (const area of ROOM_IDS) {
      rooms[area] = await roomRun(area, stateIn(area));
      console.log(area, JSON.stringify(rooms[area]));
    }
    result.rooms = rooms;

    // Why the earlier run's floor click did not move the cat in A05, A06 and A08: each room unsettled (its overheard scene
    // not played) from three saves, a click on a person's figure, and a click on the "Go up" button of act 4's call.
    const raw: Record<string, unknown> = {};
    const person = (area: string) => Object.values(STANDS[area])[0];
    for (const area of ['A05', 'A06', 'A08']) {
      const cases = [
        ['arrival', stateIn(area), undefined], ['newGame', newGame(pub, 0, { sessionMinutes: 60 }), undefined], ['act4Call', late, undefined],
        ['personClick', settle(stateIn(area)), { x: person(area).x, y: person(area).y - 40 }], ['goUpClick', late, { x: 960, y: 990 }],
      ] as const;
      for (const [name, s, at] of cases) {
        const { context, page } = await open(browser, saveOf({ ...s, area, flags: [...s.flags, 'visited:' + area] }));
        try {
          await enterRoom(page, false);
          await record(page);
          await sleep(1500);
          const busy = await page.evaluate(() => (window as any).__game.scene.getScene('Room').busy);
          const walk = await walkSpeed(page, area, at);
          raw[`${area}:${name}`] = { pendingScene: nextScene(pub, { ...s, area }) ?? null, callWaiting: !!waiting(pub, { ...s, area }), busyBeforeClick: busy, click: { x: walk.to, y: at?.y ?? FLOOR_CLICK_Y }, moved: walk.moved, pxPerSec: walk.pxPerSec, clickHits: walk.clickHits };
        } finally { await context.close(); }
        console.log(area, name, JSON.stringify(raw[`${area}:${name}`]));
      }
    }
    result.unsettled = raw;

    // A02 in more saves (later acts change its pictures), each walk across the whole floor and the gap under the bed.
    const a02: Record<string, unknown> = {};
    for (const [name, s] of [['arrival', stateIn('A02')], ['beforeE14', before.get('E14')!], ['act4', { ...late, area: 'A02' }]] as const) {
      const { context, page } = await open(browser, saveOf(settle({ ...s, area: 'A02' })));
      try {
        await enterRoom(page);
        await record(page);
        await sleep(500);
        const there = await walkSpeed(page, 'A02', { x: 1700, y: FLOOR_CLICK_Y });
        const back = await walkSpeed(page, 'A02', { x: 300, y: FLOOR_CLICK_Y });
        a02[name] = { there: { pxPerSec: there.pxPerSec, meanDeltaMs: there.meanDeltaMs, meanFrameMs: there.meanFrameMs }, back: { pxPerSec: back.pxPerSec, meanDeltaMs: back.meanDeltaMs, meanFrameMs: back.meanFrameMs } };
      } finally { await context.close(); }
      console.log('A02', name, JSON.stringify(a02[name]));
    }
    result.a02 = a02;

    // Phaser's time step when frames are slow (each game step held up 50 ms, about 15 fps), with the window focused and after a blur event.
    const step: Record<string, unknown> = {};
    for (const blur of [false, true]) {
      const { context, page } = await open(browser, saveOf(settle(stateIn('A09'))));
      try {
        await enterRoom(page);
        await record(page);
        await page.evaluate(() => (window as any).__game.events.on('prestep', () => { const t = performance.now(); while (performance.now() - t < 50); }));
        if (blur) await page.evaluate(() => dispatchEvent(new Event('blur')));
        await sleep(500);
        const w = await walkSpeed(page, 'A09');
        step[blur ? 'slowFramesBlurred' : 'slowFramesFocused'] = { pxPerSec: w.pxPerSec, meanDeltaMs: w.meanDeltaMs, meanFrameMs: w.meanFrameMs, deltaToRealRatio: w.deltaToRealRatio, inFocusAll: w.inFocusAll };
      } finally { await context.close(); }
      console.log('timestep', blur, JSON.stringify(step));
    }
    result.timeStep = step;

    // Click to first feedback and to the card, for five items.
    const clicks: Record<string, unknown> = {};
    for (const { item, area } of ITEMS) {
      const s = settle(before.get(item)!);
      if (s.area !== area) throw new Error(`${item}: core path state is in ${s.area}, not ${area}`);
      const { context, page } = await open(browser, saveOf(s));
      try {
        await enterRoom(page);
        await record(page);
        await sleep(500);
        const h = ROOMS[area].hotspots.find((x) => x.item === item)!;
        const x0 = await page.evaluate(() => (window as any).__game.scene.getScene('Room').puppet.container.x);
        const st0 = await page.evaluate(() => (window as any).__game.scene.getScene('Room').puppet.state);
        await clickAt(page, h.x + h.w / 2, h.y + h.h / 2);
        const click = await lastClick(page);
        // Stage 2.8: one click runs every action, with no ability menu; an older build still shows one, so answer it if it comes.
        const first = await page.waitForFunction(() => { const f = (window as any).__rec.frames.at(-1); return f?.card ? 'card' : f?.prompt ? 'prompt' : false; }, undefined, { timeout: 30_000, polling: 'raf' });
        let scriptWait = 0, label: string | undefined;
        if (await first.jsonValue() === 'prompt') {
          const seen = await now(page);
          const choice = await page.evaluate(() => {
            const r = (window as any).__game.scene.getScene('Room');
            const bs = r.children.list.filter((o: any) => o.type === 'Container' && o.depth === 20).sort((a: any, b: any) => a.y - b.y);
            return { x: bs[0].x, y: bs[0].y, label: bs[0].list.find((t: any) => t.type === 'Text')?.text };
          });
          label = choice.label;
          await clickAt(page, choice.x, choice.y);
          scriptWait = (await lastClick(page)) - seen; // the script's own reaction time on the prompt, left out of "toCardMs"
          await page.waitForFunction(() => (window as any).__rec.frames.at(-1)?.card, undefined, { timeout: 30_000, polling: 'raf' });
        }
        const fs = await frames(page, click - 1);
        const feedback = fs.find((f) => f.t > click && ((f.x !== null && f.x !== x0) || f.st !== st0 || f.prompt || f.card))!;
        const card = fs.find((f) => f.t > click && f.card)!;
        clicks[item] = {
          area, ability: label ?? 'all', distancePx: round(Math.abs(h.x + h.w / 2 - x0)),
          toFirstFeedbackMs: round(feedback.t - click), toCardMs: round(card.t - click - scriptWait), scriptReactionMs: round(scriptWait),
        };
      } finally { await context.close(); }
      console.log(item, JSON.stringify(clicks[item]));
    }
    result.clicks = clicks;

    // First room playable from a save (A02, act 1), unthrottled and on Fast 4G; a fresh context each, so no cache.
    const load: Record<string, unknown> = {};
    for (const [name, throttle] of [['unthrottled', undefined], ['fast4g', FAST_4G]] as const) {
      const runs: { title: number; playable: number; allRooms: number }[] = [];
      const backgrounds = ROOM_IDS.map((a) => `/images/room/${a}.`); // .png or the build's .webp
      for (let k = 0; k < 3; k++) {
        const { context, page } = await open(browser, saveOf(settle(arrivals.get('A02')!)), throttle);
        try {
          const r = await enterRoom(page);
          // Every room's picture has arrived (as a texture or into the cache by the background fetch, stage 2.6): the last one's end.
          const allRooms = await page.waitForFunction((keys) => {
            const done = keys.map((k) => performance.getEntriesByType('resource').find((e) => e.name.includes(k) && (e as PerformanceResourceTiming).responseEnd > 0) as PerformanceResourceTiming | undefined);
            return done.every(Boolean) && Math.max(...done.map((e) => e!.responseEnd));
          }, backgrounds, { timeout: 120_000, polling: 100 }).then((h) => h.jsonValue() as Promise<number>);
          runs.push({ ...r, allRooms });
        } finally { await context.close(); }
      }
      const med = (k: 'title' | 'playable' | 'allRooms') => round(runs.map((r) => r[k]).sort((a, b) => a - b)[1]);
      load[name] = { titleReadyMs: med('title'), playableMs: med('playable'), allRoomsMs: med('allRooms'), runs: runs.map((r) => ({ title: round(r.title), playable: round(r.playable), allRooms: round(r.allRooms) })), ...(throttle ? { conditions: throttle } : {}) };
      console.log('load', name, JSON.stringify(load[name]));
    }
    result.load = load;

    // One scene.restart() in A02: from the call until the room is drawn and free again (median of 5).
    {
      const { context, page } = await open(browser, saveOf(settle(arrivals.get('A02')!)));
      try {
        await enterRoom(page);
        const times: number[] = [];
        for (let k = 0; k < 5; k++) {
          await sleep(500);
          // From the call to the first game step after it in which the new room is drawn and free; the restart itself runs on the next step.
          times.push(await page.evaluate(() => new Promise<number>((done) => {
            const g = (window as any).__game, r = g.scene.getScene('Room');
            const t0 = performance.now();
            const old = r.puppet;
            const check = () => { if (r.sys.isActive() && !r.busy && r.puppet && r.puppet !== old && r.puppet.container.active) { g.events.off('poststep', check); done(performance.now() - t0); } };
            r.scene.restart();
            g.events.on('poststep', check);
          })));
        }
        const sorted = [...times].sort((a, b) => a - b);
        result.restartA02 = { medianMs: round(sorted[2]), runsMs: times.map((t) => round(t)) };
        console.log('restart', JSON.stringify(result.restartA02));
      } finally { await context.close(); }
    }
  }
  writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
  console.log(`wrote ${OUT}`);
} finally {
  await browser?.close();
  try { process.kill(-server.pid!); } catch { /* already gone */ } // the whole group: npx starts vite as a child
  rmSync(served, { recursive: true, force: true }); // only the hooked copy this run made
}
