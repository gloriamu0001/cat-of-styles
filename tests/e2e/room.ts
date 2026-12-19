// Step 5.4 and 5.5 screens on a running dev server: a room at three screen shapes (plaque, menu, door tags, glows), the
// hover ring, the cat's step row, the New find oval and the menu's dot, in English and Dutch. Checks the plaque's text
// and that the room fills the canvas, then leaves the room by the menu (no window to close here: a room is the page).
// Run: npx vite --port 5182 --strictPort, then node tests/e2e/room.ts [base URL]. Shots go to docs/reviews/stage-5/room/
// (or $SHOTS). Also every room at 1920x1080 and 844x390 ($LANGS, default en,nl,zh): door tags at full size, never over people,
// glows, the plaque or the menu, by their doorway and a margin from the screen's edges (stage 5c A3 A4, stage 5d).
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';
import type { GameState } from '../../src/shared/content.ts';
import { newGame } from '../../src/shared/engine.ts';
import { loadContent } from '../../src/shared/validate.ts';
import { ROOMS } from '../../src/client/rooms.ts';

const BASE = process.argv[2] ?? 'http://localhost:5182/';
const OUT = process.env.SHOTS ?? 'docs/reviews/stage-5/room';
const { pub } = loadContent();
const NL: Record<string, string> = (await import('../../content/i18n/nl.json', { with: { type: 'json' } })).default;
const ZH: Record<string, string> = (await import('../../content/i18n/zh.json', { with: { type: 'json' } })).default;
type Pt = { x: number; y: number };

const browser = process.env.PW_CHROMIUM ? await chromium.launch({ executablePath: process.env.PW_CHROMIUM }) : await chromium.launch({ channel: 'chrome' });
const problems: string[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const shoot = async (page: Page, name: string) => { await sharp(await page.screenshot()).webp({ quality: 82 }).toFile(`${OUT}/${name}.webp`); console.log(`shot ${name}`); };

async function open(area: string, size: [number, number], opts: { lang?: string; state?: Partial<GameState> } = {}): Promise<Page> {
  const s: GameState = { ...newGame(pub, 0, { sessionMinutes: 60 }), area, ...opts.state };
  const save = JSON.stringify({ ...s, actStartedAt: Object.fromEntries(Object.keys(s.actStartedAt).map((k) => [k, Date.now()])) });
  const phone = size[1] < 500;
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1, ...(phone ? { hasTouch: true, isMobile: true } : {}) });
  await context.addInitScript(([save, lang]) => {
    localStorage.setItem('cat-of-styles:save:v1', save!);
    localStorage.setItem('cat-of-styles:firstuse', JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps']));
    if (lang) localStorage.setItem('cat-of-styles:lang', lang);
  }, [save, opts.lang ?? ''] as const);
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${area} ${size}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`${area} ${size}: console ${m.text()}`); });
  await page.goto(BASE);
  const labels = ['Continue'].map((l) => (opts.lang === 'nl' ? NL[l] ?? l : opts.lang === 'zh' ? ZH[l] ?? l : l));
  for (let i = 0; i < 120; i++) { // the title's buttons, as they come, until the room runs
    const at = await page.evaluate((ls) => {
      const g = (window as any).__game, s = g?.scene.getScene('Title');
      if (g?.scene.getScene('Room')?.sys.isActive()) return 'room';
      const c = s?.sys.isActive() && s.children.list.find((o: any) => o.type === 'Container' && o.list?.some((t: any) => ls.includes(t.text)));
      return c ? { x: c.x, y: c.y } : undefined;
    }, labels);
    if (at === 'room') break;
    if (at) await tap(page, await pageToCss(page, at));
    await sleep(500);
  }
  await free(page).catch(async (e) => { await shoot(page, `failed-${area}`); throw e; });
  await sleep(900);
  return page;
}

/** A page point (1920 by 1080, centred on the canvas) on the screen. */
const pageToCss = (page: Page, p: Pt) => page.evaluate((p) => {
  const g = (window as any).__game, c = g.canvas.getBoundingClientRect(), k = c.width / g.scale.gameSize.width;
  return { x: c.x + (p.x + (g.scale.gameSize.width - 1920) / 2) * k, y: c.y + (p.y + (g.scale.gameSize.height - 1080) / 2) * k };
}, p);
/** A room point on the screen, through the room camera. */
const roomToCss = (page: Page, p: Pt) => page.evaluate((p) => {
  const g = (window as any).__game, cam = g.scene.getScene('Room').cameras.main, c = g.canvas.getBoundingClientRect(), k = c.width / g.scale.gameSize.width;
  return { x: c.x + (p.x - cam.worldView.x) * cam.zoom * k, y: c.y + (p.y - cam.worldView.y) * cam.zoom * k };
}, p);
const tap = async (page: Page, p: Pt) => { await page.mouse.click(p.x, p.y); };
const free = (page: Page) => page.waitForFunction(() => {
  const r = (window as any).__game?.scene.getScene('Room');
  return r?.sys.isActive() && r.puppet?.container?.active && !r.busy;
}, undefined, { timeout: 60_000, polling: 'raf' });

/** The checks for one room screen: the plaque names the room, the painting covers the canvas (or says it cannot), the tags are on screen. */
async function check(page: Page, area: string, lang?: string) {
  const phone = (page.viewportSize()?.height ?? 1080) < 500;
  const want = pub.areas.find((a) => a.id === area)!.name;
  const r = await page.evaluate(() => {
    const g = (window as any).__game, room = g.scene.getScene('Room'), cam = room.cameras.main, v = cam.worldView;
    const texts = room.children.list.flatMap((o: any) => (o.type === 'Container' ? o.list : [o])).filter((o: any) => o.type === 'Text').map((o: any) => o.text);
    const tags = room.children.list.filter((o: any) => String(o.name).startsWith('door-tag:')).map((o: any) => { const z = o.list.find((c: any) => c.type === 'Zone'); return { name: o.name, x: o.x, y: o.y, w: o.width * o.scaleX, h: o.height * o.scaleY, k: o.scaleX * cam.zoom, tw: z.width * o.scaleX, th: z.height * o.scaleY }; });
    const box = (b: any) => ({ x: b.x, y: b.y, w: b.width, h: b.height });
    const people = [room.poirot, ...room.children.list.filter((o: any) => o.type === 'Image' && /^images\/figure\//.test(o.texture?.key ?? ''))].filter((o: any) => o?.active).map((o: any) => box(o.getBounds()));
    // What a tag never covers (stage 5d): the clue glows' rings, the plaque, and the menu (the Hud's drawn pieces, its page in the canvas's top-right corner).
    const glows = room.children.list.filter((o: any) => o.visible && /^ui:glow:/.test(o.texture?.key ?? '')).map((o: any) => { const [w, h] = o.texture.key.slice(8).split('x').map(Number); return { x: o.x - w / 2, y: o.y - h / 2, w, h }; });
    const cw = g.scale.gameSize.width, leaves: any[] = [];
    const walk = (o: any) => { if (!o.visible) return; if (o.list) o.list.forEach(walk); else if (o.type !== 'Zone' && o.getBounds && o.alpha > 0) leaves.push(o.getBounds()); };
    g.scene.getScene('Hud').children.list.forEach(walk);
    const top = leaves.filter((b) => b.bottom < 200), mx = cw - 1920;
    const menuBox = top.length ? { x: Math.min(...top.map((b) => b.x)) + mx, y: Math.min(...top.map((b) => b.y)), r: Math.max(...top.map((b) => b.right)) + mx, b: Math.max(...top.map((b) => b.bottom)) } : undefined;
    const menuRoom = menuBox && { x: v.x + menuBox.x / cam.zoom, y: v.y + menuBox.y / cam.zoom, w: (menuBox.r - menuBox.x) / cam.zoom, h: (menuBox.b - menuBox.y) / cam.zoom };
    const doors = Object.fromEntries(room.children.list.filter((o: any) => String(o.name).startsWith('door-tag:')).map((o: any) => [o.name, o.getData('door')]));
    return { texts, tags, people, doors, keep: { glows, plaque: room.plate && box(room.plate.getBounds()), menu: menuRoom }, cssPerRoom: cam.zoom / g.scale.displayScale.x,
      view: { x: v.x, y: v.y, w: v.width, h: v.height }, menu: g.scene.getScene('Hud')?.sys.isActive() };
  });
  const name = lang === 'nl' ? NL[want] ?? want : lang === 'zh' ? ZH[want] ?? want : want;
  if (!r.texts.includes(name)) problems.push(`${area}: no plaque saying "${name}"`);
  if (!r.menu) problems.push(`${area}: no menu`);
  for (const t of r.tags) if (t.x - t.w / 2 < r.view.x - 1 || t.x + t.w / 2 > r.view.x + r.view.w + 1 || t.y - t.h / 2 < r.view.y - 1 || t.y + t.h / 2 > r.view.y + r.view.h + 1) problems.push(`${area}: a door tag off screen at ${Math.round(t.x)},${Math.round(t.y)}`);
  for (const t of r.tags) if (t.k < 0.999) problems.push(`${area}: ${t.name} shrunk to ${t.k.toFixed(2)}`);
  if (process.env.DEBUG_TAGS) console.log(JSON.stringify({ area, tags: r.tags, people: r.people }));
  for (const [i, t] of r.tags.entries()) for (const u of r.tags.slice(i + 1)) if (Math.abs(t.x - u.x) < (t.w + u.w) / 2 && Math.abs(t.y - u.y) < (t.h + u.h) / 2) problems.push(`${area}: ${t.name} overlaps ${u.name}`);
  const on = (t: any, b: any) => t.x - t.w / 2 < b.x + b.w - 0.5 && t.x + t.w / 2 > b.x + 0.5 && t.y - t.h / 2 < b.y + b.h - 0.5 && t.y + t.h / 2 > b.y + 0.5;
  for (const t of r.tags) for (const b of r.people) if (on(t, b)) problems.push(`${area}: ${t.name} covers someone`);
  // Stage 5d: a margin from every screen edge (12 CSS px on a phone, 24 on a desktop), clear of the glows, the plaque and the menu, by its doorway.
  const margin = phone ? 12 : 24;
  for (const t of r.tags) {
    const edge = Math.min(t.x - t.w / 2 - r.view.x, r.view.x + r.view.w - t.x - t.w / 2, t.y - t.h / 2 - r.view.y, r.view.y + r.view.h - t.y - t.h / 2) * r.cssPerRoom;
    if (edge < margin - 0.5) problems.push(`${area} ${lang ?? 'en'} ${phone ? 'phone' : 'desktop'}: ${t.name} ${edge.toFixed(1)} CSS px from the screen's edge`);
    for (const [what, list] of [['a clue glow', r.keep.glows], ['the plaque', [r.keep.plaque]], ['the menu', [r.keep.menu]]] as const) {
      if (list.some((b: any) => b && on(t, b))) problems.push(`${area} ${lang ?? 'en'} ${phone ? 'phone' : 'desktop'}: ${t.name} covers ${what}`);
    }
    const d = r.doors[t.name], gap = d && Math.max(d.x - (t.x + t.w / 2), t.x - t.w / 2 - (d.x + d.w), d.y - (t.y + t.h / 2), t.y - t.h / 2 - (d.y + d.h));
    // Its tap zone on a glowing thing's click box would leave the room instead (the full play: A07 phone, Garden on E31).
    const tap = { ...t, w: t.tw, h: t.th };
    for (const hs of ROOMS[area]?.hotspots ?? []) if (r.keep.glows.some((g: any) => Math.abs(g.x + g.w / 2 - (hs.x + hs.w / 2)) < 1 && Math.abs(g.y + g.h / 2 - (hs.y + hs.h / 2)) < 1) && on(tap, hs)) problems.push(`${area} ${lang ?? 'en'} ${phone ? 'phone' : 'desktop'}: ${t.name}'s tap zone lies on ${hs.item}`);
    if (gap > Math.max(t.w, t.h) + 1) problems.push(`${area}: ${t.name} ${Math.round(gap)} px from its doorway`);
  }
  return r;
}

mkdirSync(OUT, { recursive: true });
try {
  // Every room, desktop and phone, in English, Dutch and Chinese (act 2: the ground floor open, people about).
  for (const lang of (process.env.LANGS ?? 'en,nl,zh').split(',')) for (const area of (process.env.AREAS ?? pub.areas.map((a) => a.id).join(',')).split(',')) for (const size of [[1920, 1080], [844, 390]] as const) {
    const page = await open(area, [...size], { lang, state: { act: 2 } });
    const r = await check(page, area, lang === 'en' ? undefined : lang);
    console.log(`${lang} ${area} ${size.join('x')}: ${r.tags.map((t: any) => t.name.slice(9)).join(' ')}`);
    await shoot(page, `tags-${lang}-${area}-${size.join('x')}`);
    await page.context().close();
  }
  // The room at three shapes of screen, and Dutch.
  for (const [label, size] of [['1920x1080', [1920, 1080]], ['844x390', [844, 390]], ['1024x768', [1024, 768]]] as const) {
    const page = await open('A02', [...size]);
    await check(page, 'A02');
    await shoot(page, `A02-${label}`);
    // A window over the room still sits on the page, its scrim over the whole screen; Esc closes it.
    await page.evaluate(() => (window as any).__game.scene.getScene('Hud').press('notebook'));
    await sleep(900);
    await shoot(page, `A02-notebook-${label}`);
    await page.keyboard.press('Escape');
    await sleep(500);
    if (await page.evaluate(() => (window as any).__game.scene.getScene('Panel').sys.isActive())) problems.push(`${label}: Esc did not close the notebook`);
    await page.context().close();
  }
  { // A new shape of screen while in the room: the cameras, the plaque and the tags follow.
    const page = await open('A02', [1920, 1080]);
    await page.setViewportSize({ width: 844, height: 390 });
    await sleep(1200);
    await check(page, 'A02');
    await shoot(page, 'A02-resized-to-844x390');
    await page.context().close();
  }
  for (const size of [[1920, 1080], [844, 390]] as const) {
    const page = await open('A02', [...size], { lang: 'nl' });
    await check(page, 'A02', 'nl');
    await shoot(page, `A02-nl-${size.join('x')}`);
    await page.context().close();
  }
  // Another room at the 4:3 size, with bands where its painting is too narrow (needs an outpainting fix).
  { const page = await open('A10', [1024, 768]); await check(page, 'A10'); await shoot(page, 'A10-1024x768'); await page.context().close(); }
  // People with their contact shadows and the room's tint, beside the doors (act 2 opens the ground floor).
  { const page = await open('A01', [1920, 1080], { state: { act: 2 } }); await check(page, 'A01'); await shoot(page, 'A01-people-1920x1080'); await page.context().close(); }

  // Hover, the hinted glow, the step row, the New find, the menu's dot; desktop, phone, and the phone in Chinese.
  for (const [size, lang] of [[[1920, 1080], 'en'], [[844, 390], 'en'], [[844, 390], 'zh']] as const) {
  const tail = size[0] === 1920 ? '' : `-${lang}-${size.join('x')}`;
  const page = await open('A02', [...size], { lang, state: { hintsUsed: ['bottle:soft', 'bottle:firm'], poirot: 'A02' } }); // with Poirot beside the cat
  await shoot(page, `A02-hinted${tail}`); // the wash-stand glows steadily: Poirot's firm hint points at it
  const drawers = await roomToCss(page, { x: 1335 + 80, y: 430 + 35 }); // E11, the chest of drawers
  await page.mouse.move(drawers.x, drawers.y);
  await sleep(400);
  await shoot(page, `A02-hover${tail}`);
  const stand = await roomToCss(page, { x: 1185 + 72, y: 478 + 36 }); // E14, the wash-stand
  await tap(page, stand);
  let row = false;
  for (let i = 0; i < 60 && !row; i++) { // the bubble with the steps, while the cat goes
    row = await page.evaluate(() => (window as any).__game.scene.getScene('Room').children.list.some((o: any) => o.type === 'Container' && o.depth >= 14 && o.depth < 15));
    if (!row) await sleep(50);
  }
  if (!row) problems.push('no step row while the cat went to the wash-stand');
  await sleep(250);
  await shoot(page, `A02-steps${tail}`);
  await page.waitForFunction(() => !!(globalThis as any).__cat?.card, undefined, { timeout: 20_000 }); // the card (Card.ts sets it in dev)
  await sleep(500);
  await page.keyboard.press('Escape');
  await sleep(700);
  await shoot(page, `A02-newfind${tail}`);
  const found = () => page.evaluate(() => (window as any).__game.scene.getScene('Room').children.list.some((o: any) => o.list?.some((p: any) => p.name === 'new-find')));
  if (!(await found())) problems.push('no New find page after the card');
  await sleep(3200);
  if (!(await found())) problems.push('the New find page did not wait for a click');
  await tap(page, await pageToCss(page, { x: 960, y: 540 }));
  await sleep(500);
  if (await found()) problems.push('a click did not close the New find page');
  await shoot(page, `A02-menudot${tail}`);
  await page.context().close();
  }
} finally {
  await browser.close();
}
if (problems.length) { console.log(`FAIL\n${[...new Set(problems)].join('\n')}`); process.exit(1); }
console.log('room: ok');
