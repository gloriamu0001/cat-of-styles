// Release check, section 2 (docs/playtest/release-checklist.md): one full play of the BUILT game, from the title to the
// end of the reveal, with every console error, warning, page error and failed request recorded. Fails on any error or
// failed request; prints the warnings for Gloria to decide on.
// The play is the player's own inputs: New game, a tap through the opening, then in each act the cat walks to rooms
// (door tags, else the Map from the menu) and finds every core item (taps on the room's areas, on people and their talk
// rows, Show, a person's feet to sniff, the cat itself to meow for Poirot), until Solve; then Make your case (the right who, how and why), the Verdict, Hear the whole story, the reveal.
// What to do next comes from the engine (closure from the saved state, as the dev jump does); how to do it is a tap.
// Debug hooks: window.__game, set by rewriting the bundle's preBoot as it loads (as walkshots.ts and talk.ts do), is
// read only to find where things are on screen and whether the room is free. The game's state is read from its save.
// Run: node tests/e2e/fullplay.ts [--no-build] [--only 1920|844]   (PW_CHROMIUM=<path> picks the browser, else Chrome)
import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { chromium, type Browser, type Page } from 'playwright';
import type { Action, GameState } from '../../src/shared/content.ts';
import { actions, apply } from '../../src/shared/engine.ts';
import { entryName } from '../../src/shared/text.ts';
import { closure } from '../../src/shared/solver.ts';
import { loadContent } from '../../src/shared/validate.ts';
import { layoutFor } from '../../src/client/rooms.ts';
import { STANDS } from '../../src/client/stands.ts';
import caseData from '../../content/public/case.json' with { type: 'json' };

const PORT = 5227;
const BASE = `http://localhost:${PORT}/`;
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : undefined;
const { pub, sec } = loadContent();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const progress = (s: GameState) => [s.notebook.length, s.flags.length, s.shown.length, s.act].join();
const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
type Pt = { x: number; y: number };

if (!process.argv.includes('--no-build')) execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true });
const stop = () => { try { process.kill(-server.pid!); } catch { /* already gone */ } }; // the whole group: npx starts vite as a child
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { stop(); process.exit(130); });

// In the page: where a text or a room point is on the screen (as review.ts).
const INIT = () => {
  const w = window as any;
  const shown = (o: any): boolean => o.visible !== false && o.alpha > 0.01 && (!o.parentContainer || shown(o.parentContainer));
  const top = (o: any): any => (o.parentContainer ? top(o.parentContainer) : o);
  w.__cam = (scene: any, o?: any) => (scene.sys.settings.key === 'Room' && (!o || top(o).depth >= 5) ? scene.cameras.getCamera('page') : scene.cameras.main);
  w.__css = (scene: any, x: number, y: number, o?: any) => {
    const g = w.__game, cam = w.__cam(scene, o), c = g.canvas.getBoundingClientRect(), k = c.width / g.scale.gameSize.width;
    return { x: c.x + (cam.x + (x - cam.worldView.x) * cam.zoom) * k, y: c.y + (cam.y + (y - cam.worldView.y) * cam.zoom) * k };
  };
  w.__find = (key: string, label: string, depth?: number) => {
    const s = w.__game?.scene.getScene(key);
    if (!s?.sys.isActive()) return undefined;
    let hit: any;
    const walk = (list: any[]) => { for (const o of list) {
      if (o.type === 'Text' && shown(o) && (depth === undefined || top(o).depth === depth) && o.text.replace(/\s+/g, ' ').startsWith(label)) hit = o; // a phone wraps a long row in two lines
      if (o.list && o.visible !== false) walk(o.list);
    } };
    walk(s.children.list);
    if (!hit) return undefined;
    const b = hit.getBounds();
    return w.__css(s, b.centerX, b.centerY, hit);
  };
};

type Run = { name: string; w: number; h: number; touch: boolean };
const report: string[] = [];
let failed = 0;

async function play(browser: Browser, run: Run) {
  const t0 = Date.now();
  const errors: string[] = [], warnings: string[] = [], unreachable = new Set<string>(), covered = new Set<string>(), keys = new Set<string>(), hooks = new Set<string>(['window.__game: positions on screen and whether the room is free']);
  const context = await browser.newContext({ viewport: { width: run.w, height: run.h }, deviceScaleFactor: run.touch ? 2 : 1, ...(run.touch ? { hasTouch: true, isMobile: true } : {}) });
  await context.addInitScript(INIT);
  let hooked = false;
  await context.route(/\/assets\/.*\.js(\?.*)?$/, async (route) => {
    const res = await route.fetch();
    const text = await res.text();
    const body = text.replace(/preBoot:\(?([\w$]+)\)?=>\{/, (_m, g) => { hooked = true; return `preBoot:${g}=>{window.__game=${g};`; });
    await route.fulfill({ response: res, body });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(`page error: ${e.message}`));
  page.on('console', (m) => {
    const where = m.location()?.url ? ` (${m.location().url.replace(BASE, '')}:${m.location().lineNumber})` : '';
    if (m.type() === 'error') errors.push(`console error: ${m.text()}${where}`);
    else if (m.type() === 'warning') warnings.push(`${m.text()}${where}`);
  });
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url().replace(BASE, '')} (${r.failure()?.errorText})`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url().replace(BASE, '')}`); });

  const ev = <T,>(code: string, ...a: unknown[]): Promise<T> => page.evaluate(([c, a]) => new Function('g', 'a', c)((window as any).__game, a), [code, a] as const) as Promise<T>;
  const tap = async (p: Pt) => { if (run.touch) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); };
  const find = (key: string, label: string, depth?: number) => page.evaluate(([k, l, d]) => (window as any).__find(k, l, d ?? undefined), [key, label, depth ?? null] as const) as Promise<Pt | undefined>;
  const waitText = async (key: string, label: string, ms = 30_000) => {
    for (let t = 0; t < ms; t += 200) { const at = await find(key, label); if (at) return at; await sleep(200); }
    throw new Error(`no "${label}" in ${key} within ${ms / 1000} s`);
  };
  const until = async (code: string, what: string, ms = 60_000) => {
    for (let t = 0; t < ms; t += 200) { if (await ev<boolean>(code)) return; await sleep(200); }
    throw new Error(`timed out: ${what}`);
  };
  /** A point of the 1920 by 1080 page, centred on the canvas. */
  const pagePt = (x: number, y: number) => ev<Pt>(`const c = g.canvas.getBoundingClientRect(), k = c.width / g.scale.gameSize.width;
    return { x: c.x + (a[0] + (g.scale.gameSize.width - 1920) / 2) * k, y: c.y + (a[1] + (g.scale.gameSize.height - 1080) / 2) * k };`, x, y);
  const roomPt = (x: number, y: number) => ev<Pt>("return window.__css(g.scene.getScene('Room'), a[0], a[1], { depth: 0 })", x, y);
  const state = () => page.evaluate(() => JSON.parse(localStorage.getItem('cat-of-styles:save:v1') ?? 'null')) as Promise<GameState | null>;
  const on = (k: string) => ev<boolean>(`return !!g.scene.getScene(${JSON.stringify(k)})?.sys.isActive()`);
  const shot = async (why: string) => { const f = `${tmpdir()}/fullplay-${run.name.replace(/\W+/g, '-')}.png`; await page.screenshot({ path: f }).catch(() => undefined); return `${why} (screenshot ${f})`; };
  const log = (s: string) => console.log(`${run.name} ${((Date.now() - t0) / 1000).toFixed(0)}s: ${s}`);

  /** The menu: the folded pill (the top-right zone in the Hud, as review.ts), then the row. */
  const menu = async (label: string) => {
    await tap(await ev<Pt>(`const h = g.scene.getScene('Hud'), zs = [];
      const walk = (l) => { for (const o of l) { if (o.list) walk(o.list); else if (o.type === 'Zone' && o.input?.enabled) zs.push(o.getBounds()); } };
      walk(h.children.list);
      const b = zs.sort((p, q) => p.y - q.y || q.right - p.right)[0];
      return window.__css(h, b.centerX, b.centerY)`));
    await tap(await waitText('Hud', label, 5_000));
  };

  /** A visible window × in the room (an evidence card's), as review.ts finds it. */
  const closeX = () => ev<Pt | undefined>(`let hit; const r = g.scene.getScene('Room');
    const shown = (o) => o.visible !== false && (!o.parentContainer || shown(o.parentContainer));
    const walk = (l) => { for (const o of l) { if (o.texture?.key?.startsWith?.('ui:close') && o.parentContainer && shown(o)) hit = o.parentContainer; if (o.list) walk(o.list); } };
    walk(r.children.list);
    if (!hit) return undefined; const m = hit.getWorldTransformMatrix(); return window.__css(r, m.tx, m.ty, hit);`);

  /** What the room shows now. */
  const look = () => ev<{ room: boolean; busy: boolean; moving: boolean; list: boolean; panel: boolean; other: string }>(`
    const r = g.scene.getScene('Room');
    const other = ['Title', 'Opening', 'Case', 'Reveal'].find((k) => g.scene.getScene(k)?.sys.isActive()) ?? '';
    return { room: r.sys.isActive(), busy: !!r.busy, moving: !!r.puppet?.drive?.moving, panel: g.scene.getScene('Panel').sys.isActive(), other,
      list: r.sys.isActive() && r.children.list.some((o) => o.depth === 21 && o.type === 'Text' && o.visible) };`);

  /**
   * The next core action that makes progress from `s`, and the area it is done in; none once the night is solved up to
   * Solve. Poirot stays where he was called (R2): when the closure has him elsewhere for that action, the next input is
   * the meow in the room where the closure called him.
   */
  const next = (s: GameState): { a: Action; at: string } | undefined => {
    const path: Action[] = [];
    closure(pub, s, { coreOnly: true }, path);
    let x = s;
    for (const a of path) {
      const before = progress(x), at = x.area, pre = x;
      x = apply(pub, x, a, 0).state;
      // A use with no hotspot in its room (E42, the letter Evie hands over: only a seen: flag) has no tap: noted, skipped.
      if (a.type === 'use' && !layoutFor(pub, at).hotspots.some((h) => h.item === a.item)) { unreachable.add(`${a.item} (${a.ability}) in ${at}`); continue; }
      if (progress(x) === before) continue;
      // Does it need Poirot where it is done (a topic, Show, a desk he opens)? Then meow there first, unless he is there.
      const offered = actions(pub, { ...pre, poirot: s.poirot }).some((b) => JSON.stringify(b) === JSON.stringify(a));
      if (s.poirot !== at && !offered) return { a: { type: 'call' }, at };
      return { a, at };
    }
    return undefined;
  };

  /** Taps through whatever plays (cards, lines, New find, act cards, overheard scenes) until the room is free for a while. */
  const settle = async (ms = 120_000) => {
    let calm = 0;
    for (let t = 0; t < ms; t += 400) {
      const v = await look();
      if (v.panel) { // a window the play did not ask for: Esc, and say which
        const kind = await ev<string>("return g.scene.getScene('Panel').kind + ' ' + (g.scene.getScene('Panel').arg ?? '')");
        log(`a ${kind} window was open: Esc`);
        keys.add(`Esc closed a ${kind} window`);
        await page.keyboard.press('Escape'); await sleep(400); continue;
      }
      if (v.list) { await talkRow(); calm = 0; await sleep(600); continue; }
      if (v.room && !v.busy && !v.moving && !v.other) { if (++calm >= 4) return; await sleep(400); continue; }
      calm = 0;
      if (v.room && v.busy) await tap(await closeX() ?? await pagePt(100, 1040)); // a card closes by its ×; a line, New find, an act card go on at a tap
      await sleep(400);
    }
    throw new Error(await shot('the room never came free'));
  };

  /** The talk list is open: tap the needed topic's row (scrolling it in), else tap outside to close it. */
  /** A touch swipe up over the talk list's shown rows (Playwright's touchscreen only taps: the DevTools protocol drags). */
  const swipeList = async () => {
    const ys = await ev<Pt[]>(`const r = g.scene.getScene('Room'), out = [];
      const walk = (l) => { for (const o of l) { if (o.list && o.visible !== false) walk(o.list); else if (o.type === 'Text' && o.visible && o.alpha > 0.01) { const b = o.getBounds(); out.push(window.__css(r, b.centerX, b.centerY, o)); } } };
      walk(r.children.list.filter((o) => o.depth === 21 && o.visible));
      return out;`);
    if (ys.length < 2) return;
    const from = ys.reduce((a, b) => (b.y > a.y ? b : a)), to = ys.reduce((a, b) => (b.y < a.y ? b : a));
    const cdp = await context.newCDPSession(page);
    const touch = (type: string, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: from.x, y }] } as never);
    await touch('touchStart', from.y);
    for (let k = 1; k <= 8; k++) { await touch('touchMove', from.y + ((to.y - from.y) * k) / 8); await sleep(16); }
    await touch('touchEnd', to.y);
    await cdp.detach();
  };

  const talkRow = async () => {
    const s = (await state())!;
    const n = next(s);
    const show = n?.a.type === 'show' ? n.a : undefined;
    const who = n?.a.type === 'topic' ? n.a.speaker : show?.to;
    // Only in that person's list ("Ask {name}" or "Show {name}" heading): another person's list closes.
    const theirs = who && (await ev<boolean>(`const r = g.scene.getScene('Room'); let hit = false;
      const walk = (l) => { for (const o of l) { if (o.type === 'Text' && o.visible && (o.text === 'Ask ' + a[0] || o.text === 'Show ' + a[0])) hit = true; if (o.list) walk(o.list); } };
      walk(r.children.list.filter((o) => o.depth === 21)); return hit;`, pub.characters.find((c) => c.id === who)?.name));
    if (theirs && (n?.a.type === 'topic' || show)) {
      // Show (R1): "Show something…" in the person's list, then the find in the second list.
      const label = show ? ((await find('Room', 'Show something', 21)) ? 'Show something' : up(entryName(pub, show.item)))
        : up(pub.lines.find((l) => l.id === (n!.a as { line: string }).line)!.topic);
      for (let i = 0; i < 16; i++) {
        const at = await find('Room', label, 21);
        if (at) { await tap(at); return; }
        // A finger: the list's down arrow while it shows (more rows below), else a swipe up over the rows shown.
        const down = run.touch && await ev<Pt | undefined>(`const r = g.scene.getScene('Room');
          const arrows = r.children.list.filter((o) => o.depth === 21.5 && o.visible).sort((p, q) => q.y - p.y);
          const z = arrows[0]?.list?.[1]; if (!z) return undefined; const b = z.getBounds(); return window.__css(r, b.centerX, b.centerY, arrows[0]);`);
        if (down) await tap(down);
        else if (run.touch) await swipeList();
        else { const c = await pagePt(960, 540); await page.mouse.move(c.x, c.y); await page.mouse.wheel(0, 120); }
        await sleep(300);
      }
      log(`no row "${label}" in the talk list: ${await ev<string>("return g.scene.getScene('Room').children.list.filter((o) => o.depth === 21).flatMap((o) => (o.list ?? [o]).filter((t) => t.type === 'Text').map((t) => t.text)).join(' | ')")}`);
    }
    await tap(await pagePt(120, 1000)); // outside the list
  };

  try {
    await page.goto(BASE);
    await until("return !!g?.scene.getScene('Title')?.sys.isActive()", 'the title', 90_000);
    if (!hooked) throw new Error('the bundle has no preBoot to hook: window.__game is not set');
    await sleep(1500);
    // The title and the opening: New game, then a tap on each page until the first room.
    await tap(await waitText('Title', 'New game'));
    log('New game');
    for (let i = 0; i < 300 && !(await on('Room')); i++) {
      if (await on('Opening')) {
        // The film's end: Watch again or Start playing (19 Dec 2026); the player goes on.
        const go = page.locator('#film .ends.on .go.second');
        if (await go.count()) await go.click(); else await tap(await pagePt(960, 400));
      }
      else if (await on('Panel')) { await page.keyboard.press('Space'); keys.add('Space went on through the family tree in the opening'); } // the family tree plays its lines over the opening: a tap there picks a face
      await sleep(500);
    }
    if (!(await on('Room'))) throw new Error(await shot('the opening never reached a room'));
    log('the opening played through');

    let last = '', tries = 0;
    for (let step = 0; step < 400; step++) {
      await settle();
      const s = (await state())!;
      const n = next(s);
      if (!n) break;
      tries = progress(s) === last ? tries + 1 : 0; // a trip on the way counts as a try
      last = progress(s);
      if (tries >= 10) {
        writeFileSync(`${tmpdir()}/fullplay-state.json`, JSON.stringify(s));
        throw new Error(await shot(`no progress after 10 inputs, the last for ${JSON.stringify(n.a)} in ${s.area} (act ${s.act}; state in ${tmpdir()}/fullplay-state.json)`));
      }
      const goal = n.a.type === 'travel' ? n.a.area : n.at !== s.area ? n.at : undefined; // a trip that finds something: straight there
      if (goal) {
        const tag = await ev<Pt | undefined>(`const r = g.scene.getScene('Room');
          const t = r.children.list.find((o) => o.visible && (o.name === 'door-tag:' + a[0] || o.name.startsWith('door-tag:' + a[0] + '-')));
          return t && window.__css(r, t.x, t.y, { depth: 0 });`, goal);
        // No door to it here: on a phone, Emily's bedroom (named outside the plan on the Map) goes by the hall's door.
        const hall = !tag && run.touch && goal === 'A02' && s.area !== 'A01' && await ev<Pt | undefined>(`const r = g.scene.getScene('Room');
          const t = r.children.list.find((o) => o.visible && (o.name === 'door-tag:A01' || o.name.startsWith('door-tag:A01-')));
          return t && window.__css(r, t.x, t.y, { depth: 0 });`);
        if (tag && tag.x > 0 && tag.y > 0 && tag.x < run.w && tag.y < run.h) { log(`act ${s.act}: door to ${goal}, for ${JSON.stringify(n.a)}`); await tap(tag); }
        else if (hall) { log(`act ${s.act}: door to A01 on the way to ${goal}`); await tap(hall); }
        else {
          log(`act ${s.act}: Map to ${goal}, for ${JSON.stringify(n.a)}`);
          await menu('Map');
          await until("return g.scene.getScene('Panel').sys.isActive()", 'the Map', 10_000);
          await sleep(600);
          for (let i = 0; i < 4 && (await on('Panel')); i++) { // the first Map opens with a tip, which takes the first tap
            await tap(await waitText('Panel', pub.areas.find((a) => a.id === goal)!.name));
            await sleep(1500);
          }
        }
        await sleep(2500);
        continue;
      }
      if (n.a.type === 'use') {
        const item = n.a.item;
        const h = layoutFor(pub, s.area).hotspots.find((x) => x.item === item)!;
        // Its middle, else the first point of a 5 by 5 grid on it that no door tag covers (a tag takes the tap first).
        const free = await ev<{ x: number; y: number; covered: string } | undefined>(`const r = g.scene.getScene('Room'), [x, y, w, h] = a;
          const tags = r.children.list.filter((o) => o.visible && String(o.name).startsWith('door-tag:'));
          const under = (px, py) => tags.find((t) => { const b = t.getBounds(); return px >= b.x && px <= b.right && py >= b.y && py <= b.bottom; });
          const pts = [[0.5, 0.5], ...[0.1, 0.3, 0.5, 0.7, 0.9].flatMap((i) => [0.1, 0.3, 0.5, 0.7, 0.9].map((j) => [i, j]))];
          const hit = under(x + w / 2, y + h / 2);
          for (const [i, j] of pts) if (!under(x + w * i, y + h * j)) return { x: x + w * i, y: y + h * j, covered: hit ? hit.name : '' };
          // All of it under a tag: a finger just beside it still reaches it (room/cat.ts: items within UI.touch / 2).
          for (const d of [12, 20]) for (const [px, py] of [[x + w / 2, y + h + d], [x + w + d, y + h / 2], [x - d, y + h / 2], [x + w / 2, y - d]]) if (!under(px, py)) return { x: px, y: py, covered: hit.name + ', all of it: tapped ' + d + ' px beside it' };
          return undefined;`, h.x, h.y, h.w, h.h);
        if (!free) throw new Error(await shot(`${item} in ${s.area}: door tags cover the whole hotspot`));
        if (free.covered) covered.add(`${item} in ${s.area}: ${free.covered} covers its middle; tapped the uncovered part`);
        const at = await roomPt(free.x, free.y);
        if (at.x < 0 || at.y < 0 || at.x > run.w || at.y > run.h) throw new Error(await shot(`${n.a.item} in ${s.area} is off the screen at ${Math.round(at.x)},${Math.round(at.y)}`));
        log(`act ${s.act}: ${n.a.item} (${n.a.ability})`);
        await tap(at);
      } else if (n.a.type === 'topic' || n.a.type === 'show') {
        const who = n.a.type === 'topic' ? n.a.speaker : n.a.to;
        const feet = STANDS[s.area]?.[who];
        if (!feet) throw new Error(`no stand for ${who} in ${s.area}`);
        log(`act ${s.act}: ${n.a.type === 'topic' ? `ask ${who} ${n.a.line}` : `show ${n.a.item} to ${who}`}`);
        await tap(await roomPt(feet.x, feet.y - 200));
      } else if (n.a.type === 'call') { // the meow: a tap on the cat (decision 15)
        // A point of the cat that no door tag or person covers (the cat walks in under the tag of the door it came by, and
        // can stand at someone's feet; a tap there is for the tag or the person).
        const cat = await ev<Pt>(`const r = g.scene.getScene('Room'), b = r.puppet.container.getBounds();
          const tags = r.children.list.filter((o) => o.visible && o.input?.enabled !== false && /^(door-tag|person|sniff):/.test(String(o.name))).map((t) => t.getBounds());
          const free = (x, y) => !tags.some((t) => x >= t.x - 8 && x <= t.right + 8 && y >= t.y - 8 && y <= t.bottom + 8);
          const pts = [[0.5, 0.5], ...[0.3, 0.5, 0.7].flatMap((i) => [0.2, 0.4, 0.6, 0.8].map((j) => [i, j]))];
          const [i, j] = pts.find(([i, j]) => free(b.x + b.width * i, b.y + b.height * j)) ?? [0.5, 0.5];
          return window.__css(r, b.x + b.width * i, b.y + b.height * j, { depth: 0 });`);
        log(`act ${s.act}: meow for Poirot in ${s.area}`);
        await tap(cat);
      } else if (n.a.type === 'smell') { // the sniff spot at the person's feet (decision 9)
        const spot = await ev<Pt | undefined>("const r = g.scene.getScene('Room'), z = r.children.list.find((o) => o.name === 'sniff:' + a[0]); if (!z) return undefined; const b = z.getBounds(); return window.__css(r, b.centerX, b.centerY, { depth: 0 });", n.a.person);
        if (!spot) throw new Error(await shot(`no sniff spot for ${n.a.person} in ${s.area}`));
        log(`act ${s.act}: sniff ${n.a.person}`);
        await tap(spot);
      } else if (n.a.type === 'overhear') {
        log(`act ${s.act}: overhear ${n.a.scene} (starts by itself)`);
      } else throw new Error(`no input for ${JSON.stringify(n.a)}`);
      await sleep(2000);
    }
    const s = (await state())!;
    log(`all core finds done, act ${s.act}, ${s.notebook.length} notebook entries`);

    // Solve: Make your case, the right who, how and why; the Verdict; Hear the whole story; the reveal to Play again.
    await menu('Solve');
    await until("return g.scene.getScene('Case').sys.isActive()", 'Make your case', 30_000);
    await sleep(800);
    const name = (id: string) => pub.characters.find((c) => c.id === id)!.name;
    for (const id of sec.solution.who) { await tap(await waitText('Case', name(id))); await sleep(300); }
    await tap(await waitText('Case', 'Next'));
    await sleep(500);
    const option = (q: string, id: string) => caseData.questions.find((x) => x.id === q)!.options!.find((o) => o.id === id)!.text;
    await tap(await waitText('Case', option('how', sec.solution.how).slice(0, 24)));
    await sleep(300);
    await tap(await waitText('Case', 'Next'));
    await sleep(500);
    await tap(await waitText('Case', option('why', sec.solution.why).slice(0, 24)));
    await sleep(300);
    await tap(await waitText('Case', 'Submit'));
    await waitText('Case', 'Poirot weighs your case', 30_000);
    const grades = await ev<string[]>(`const out = []; const walk = (l) => { for (const o of l) { if (o.type === 'Text' && /Right|Half right|Not quite/.test(o.text)) out.push(o.text); if (o.list) walk(o.list); } }; walk(g.scene.getScene('Case').children.list); return out;`);
    log(`Verdict: ${grades.join(', ')}`);
    if (grades.length !== 3 || grades.some((x) => !x.includes('Right'))) errors.push(`the Verdict does not show three Right for the right case: ${grades.join(', ')}`);
    await sleep(800);
    await tap(await waitText('Case', 'Hear the whole story'));
    await until("return g.scene.getScene('Reveal').sys.isActive()", 'the reveal', 30_000);
    log('the reveal');
    let end: Pt | undefined;
    // A tap goes on; the same words through 60 taps (about 30 s) is a reveal that stopped.
    const words = () => ev<string>("const out = []; const walk = (l) => { for (const o of l) { if (o.type === 'Text' && o.visible) out.push(o.text); if (o.list) walk(o.list); } }; walk(g.scene.getScene('Reveal').children.list); return out.join(' | ');");
    let was = '', same = 0;
    for (let i = 0; i < 3000 && !(end = await find('Reveal', 'Play again')); i++) {
      const now = await words();
      same = now === was ? same + 1 : 0;
      if (now !== was) { was = now; if (i % 25 === 0) log(`reveal: ${now.slice(0, 100)}`); }
      if (same >= 60) throw new Error(await shot(`the reveal stopped going on at a tap: ${now.slice(0, 160)}`));
      await tap(await pagePt(960, 300));
      await sleep(300);
    }
    if (!end) throw new Error(await shot('the reveal never reached Play again'));
    await sleep(2000); // what the last screen logs
    log('the reveal ended on Play again');
  } catch (e) {
    errors.push(`stopped: ${String(e).split('\n')[0]}`);
  }
  await context.close();
  const mins = ((Date.now() - t0) / 60_000).toFixed(1);
  const lines = [`${errors.length ? 'FAIL' : 'ok  '} ${run.name}: ${mins} min, ${errors.length} errors, ${warnings.length} warnings`,
    ...[...new Set(errors)].map((x) => `  error: ${x}`), ...[...new Set(warnings)].map((x) => `  warning: ${x}`), ...[...hooks].map((x) => `  debug hook: ${x}`),
    ...[...keys].map((x) => `  keyboard: ${x}`), ...[...unreachable].map((x) => `  no hotspot for an offered core use: ${x}`),
    ...[...covered].map((x) => `  door tag over a hotspot: ${x}`)];
  if (errors.length) failed++;
  report.push(...lines);
}

let browser: Browser | undefined;
try {
  for (let i = 0; !(await fetch(BASE).then((r) => r.ok, () => false)); i++) {
    if (i >= 150) throw new Error(`no answer from ${BASE} after 30 s`);
    await sleep(200);
  }
  browser = process.env.PW_CHROMIUM ? await chromium.launch({ executablePath: process.env.PW_CHROMIUM }) : await chromium.launch({ channel: 'chrome' });
  const runs: Run[] = [{ name: '1920x1080', w: 1920, h: 1080, touch: false }, { name: '844x390 touch', w: 844, h: 390, touch: true }];
  for (const r of runs.filter((r) => !ONLY || r.name.startsWith(ONLY))) await play(browser, r);
} finally {
  await browser?.close();
  stop();
}
console.log(report.join('\n'));
console.log(failed ? `fullplay: ${failed} failed` : 'fullplay: ok');
process.exit(failed ? 1 : 0);
