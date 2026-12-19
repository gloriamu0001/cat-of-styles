// Stage 2B check on the built game: the cat at each walk-grid doubt's stand (screenshots for Gloria in
// docs/reviews/walkgrid/stage-2b/), and leaving and entering through a door with the fade.
// Run: node tests/e2e/walkshots.ts [--no-build]   (PW_CHROMIUM=<path> picks the browser, else the installed Chrome).
// As tests/e2e/measure.ts: dist/ is copied to a temp folder and the copy's preBoot also sets window.__game.
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';
import type { GameState } from '../../src/shared/content.ts';
import { newGame } from '../../src/shared/engine.ts';
import { loadContent } from '../../src/shared/validate.ts';
import { planWalk, threshold, type Point, type Step } from '../../src/client/movement.ts';
import { WALKS } from '../../src/client/walk/index.ts';

const PORT = 4194;
const BASE = `http://localhost:${PORT}/`;
const OUT = 'docs/reviews/walkgrid/stage-2b';
const SAVE_KEY = 'cat-of-styles:save:v1'; // src/client/api.ts
const FIRST_USE_KEY = 'cat-of-styles:firstuse'; // src/client/firstUse.ts
const ALL_TIPS = JSON.stringify(['room', 'ability', 'person', 'panel', 'stuck', 'iphone', 'steps']);
const { pub } = loadContent();

/** Each doubt: the room, the stand the cat walks to (an item's, or a door's), and one line for Gloria. */
const SHOTS: { file: string; area: string; item?: string; door?: string; line: string }[] = [
  { file: 'A01-doors', area: 'A01', door: 'A02-right', line: 'A01: two doors to Emily\'s room, each with its own tag (central flight, right upper flight). The cat stands at the right upper flight. Edge tags for the library (left), the kitchen passage (right), the front door (bottom) and Cynthia\'s room (top of the stairs).' },
  { file: 'A02-E11', area: 'A02', item: 'E11', line: 'A02: E11, E13 and E14 now start left of the bed\'s foot post, in sight; the chest-of-drawers jump (E11) goes over the post.' },
  { file: 'A04-E23', area: 'A04', item: 'E23', line: 'A04: the desk jump (E23) starts beside the desk at y 760, not from the front of the room.' },
  { file: 'A04-E25', area: 'A04', item: 'E25', line: 'A04: E24 and E25 stay "walk": the cat walks to the desk or the roll-top and Poirot does the rest. Here at the roll-top (E25).' },
  { file: 'A05-E26', area: 'A05', item: 'E26', line: 'A05: the mantelpiece jump (E26) starts on the hearth. E26 is not a core item, so no click reaches it yet; the cat was sent to its stand.' },
  { file: 'A07-E31', area: 'A07', item: 'E31', line: 'A07: the parcel-book jump (E31) now starts right of the scrubbed table, under the shelf (was the front of the room).' },
  { file: 'A08-roof', area: 'A08', item: 'E33', line: 'A08: no slot for the S4 roof jump. Nothing in the game ever made it (S4 plays wherever the cat is), so it is left out. The cat at the shed door (E33).' },
  { file: 'A09-E34', area: 'A09', item: 'E34', line: 'A09: the little-table jump (E34) starts in front of the table legs (y 925). Mary\'s and John\'s doors both lead to A10; the gallery end has a tag at the bottom.' },
  { file: 'A10-E37', area: 'A10', item: 'E37', line: 'A10: the wardrobe jump (E37) starts clear of John\'s chair. Beds are blocked, not crawlable. Two doors back to the passage.' },
];

if (!process.argv.includes('--no-build')) execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
const served = mkdtempSync(join(tmpdir(), 'walkshots-dist-'));
cpSync('dist', served, { recursive: true });
let hooked = 0;
for (const f of readdirSync(join(served, 'assets')).filter((f) => f.endsWith('.js'))) {
  const file = join(served, 'assets', f), text = readFileSync(file, 'utf8');
  const next = text.replace(/preBoot:(\w+)=>\{/, (_m, g) => `preBoot:${g}=>{window.__game=${g};`);
  if (next !== text) { writeFileSync(file, next); hooked++; }
}
if (hooked !== 1) throw new Error(`expected one preBoot callback in the bundle, found ${hooked}`);
const server = spawn('npx', ['vite', 'preview', '--outDir', served, '--port', String(PORT), '--strictPort'], { stdio: 'ignore', detached: true });
for (let i = 0; !(await fetch(BASE).then((r) => r.ok, () => false)); i++) { if (i > 100) throw new Error('no server'); await new Promise((r) => setTimeout(r, 200)); }
const browser = process.env.PW_CHROMIUM ? await chromium.launch({ executablePath: process.env.PW_CHROMIUM }) : await chromium.launch({ channel: 'chrome' });
/** A screenshot as WebP: a fifth of the PNG's size. */
const shoot = async (page: Page, name: string) => { await sharp(await page.screenshot()).webp({ quality: 80 }).toFile(`${OUT}/${name}.webp`); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const problems: string[] = [];

/** A new game moved to `area` (a later act, so its doors are open), the night's clock just started. */
function save(area: string): string {
  const s: GameState = { ...newGame(pub, 0, { sessionMinutes: 60 }), area };
  return JSON.stringify({ ...s, actStartedAt: Object.fromEntries(Object.keys(s.actStartedAt).map((k) => [k, Date.now()])) });
}

async function open(area: string): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await context.addInitScript(([k, v, fk, fv]) => { localStorage.setItem(k!, v!); localStorage.setItem(fk!, fv!); }, [SAVE_KEY, save(area), FIRST_USE_KEY, ALL_TIPS]);
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(`${area}: ${e.message}`));
  await page.goto(BASE);
  for (const label of ['Continue']) {
    const at = await page.waitForFunction((l) => {
      const s = (window as any).__game?.scene.getScene('Title');
      const c = s?.sys.isActive() && s.children.list.find((o: any) => o.type === 'Container' && o.list?.some((t: any) => t.text === l));
      return c ? { x: c.x, y: c.y } : false;
    }, label, { timeout: 60_000 }).then((h) => h.jsonValue() as Promise<Point>);
    await page.mouse.click(at.x, at.y);
  }
  await free(page);
  await sleep(800);
  return page;
}
/** The room is drawn, the cat stands still, nothing is playing. */
const free = (page: Page) => page.waitForFunction(() => {
  const r = (window as any).__game?.scene.getScene('Room');
  return r?.sys.isActive() && r.puppet?.container?.active && !r.busy && r.puppet.drive && !r.puppet.drive.moving && r.puppet.drive.air === undefined;
}, undefined, { timeout: 60_000, polling: 'raf' });
const catPos = (page: Page) => page.evaluate(() => { const c = (window as any).__game.scene.getScene('Room').puppet.container; return { x: c.x, y: c.y, alpha: c.alpha, scale: Math.abs(c.scaleY) }; });

/** The planned path, drawn over the room in cyan, with the jump as a dashed line. */
async function drawPath(page: Page, steps: Step[], from: Point) {
  const lines: Point[][] = [];
  let here = from;
  for (const s of steps) {
    if (s.kind === 'walk') { lines.push([here, ...s.path]); here = s.path.at(-1)!; }
    if (s.kind === 'jump') { lines.push([s.jump.from, s.jump.to]); here = s.jump.to; }
  }
  await page.evaluate((lines) => {
    const r = (window as any).__game.scene.getScene('Room');
    const g = r.add.graphics().setDepth(0.59).lineStyle(5, 0x33e0ff, 0.9);
    for (const l of lines) { g.beginPath(); g.moveTo(l[0].x, l[0].y); for (const p of l.slice(1)) g.lineTo(p.x, p.y); g.strokePath(); }
    for (const l of lines) g.fillStyle(0x33e0ff).fillCircle(l[l.length - 1].x, l[l.length - 1].y, 8);
  }, lines);
}

mkdirSync(OUT, { recursive: true });
try {
  for (const shot of SHOTS) {
    const page = await open(shot.area);
    const room = WALKS[shot.area];
    const anchor = shot.item ? room.grid.items[shot.item] : room.grid.doors[shot.door!];
    const goal = { x: anchor.x, y: anchor.y };
    const start = await catPos(page);
    const steps = planWalk(room, { x: start.x, y: start.y, facing: 1 }, shot.item ? room.grid.items[shot.item] : goal);
    await drawPath(page, steps, start);
    await page.mouse.click(goal.x, goal.y); // a floor click on the stand: the cat walks there over the grid
    await sleep(300);
    await free(page);
    await page.keyboard.press('Escape'); // a card an item click may have opened
    await sleep(400);
    const end = await catPos(page);
    if (Math.hypot(end.x - goal.x, end.y - goal.y) > 2) problems.push(`${shot.file}: the cat stopped at ${end.x},${end.y}, not at ${goal.x},${goal.y}`);
    await shoot(page, `${shot.file}`);
    console.log(`${shot.file}: cat at ${Math.round(end.x)},${Math.round(end.y)}, scale ${end.scale.toFixed(2)}`);
    await page.context().close();
  }

  // Leave A09 by Mary's door and come out of the matching door in A10, then go back the same way.
  for (const [area, key, next] of [['A09', 'A10', 'A10'], ['A10', 'A09', 'A09']] as const) {
    const page = await open(area);
    const tag = await page.evaluate((k) => {
      const t = (window as any).__game.scene.getScene('Room').children.getByName(`door-tag:${k}`);
      return t && { x: t.x, y: t.y, alpha: t.alpha };
    }, key);
    if (!tag) { problems.push(`${area}: no door tag ${key}`); continue; }
    if (tag.alpha < 1) { problems.push(`${area}: the door to ${key} is shut in this state`); continue; }
    await page.mouse.click(tag.x, tag.y);
    await page.waitForFunction(() => (window as any).__game.scene.getScene('Room').cameras.main.fadeEffect.isRunning, undefined, { timeout: 10_000, polling: 'raf' });
    await sleep(150);
    await shoot(page, `${area}-leaving`);
    await page.waitForFunction((a) => {
      const r = (window as any).__game.scene.getScene('Room');
      return r.walkArea === a && r.puppet?.container?.active;
    }, next, { timeout: 20_000, polling: 'raf' });
    await sleep(120);
    await shoot(page, `${next}-entering`);
    await free(page);
    const at = await catPos(page);
    const room = WALKS[next];
    const back = room.doors.find((d) => (d.key ?? d.to) === area)!; // Mary's door to Mary's door
    const a = room.grid.doors[back.key ?? back.to];
    if (Math.hypot(at.x - a.x, at.y - a.y) > 2 || at.alpha !== 1) problems.push(`${next}: the cat came in at ${at.x},${at.y} (alpha ${at.alpha}), not at the door's anchor ${a.x},${a.y}`);
    console.log(`${area} -> ${next}: came out of ${back.key ?? back.to} from ${JSON.stringify(threshold(room, back))} to ${Math.round(at.x)},${Math.round(at.y)}`);
    await page.context().close();
  }

  // A door tag clicked while the room still fades in (review finding 2): the trip still happens, the room never hangs.
  {
    const page = await open('A09');
    const tagAt = (k: string) => page.evaluate((k) => { const t = (window as any).__game.scene.getScene('Room').children.getByName(`door-tag:${k}`); return t && { x: t.x, y: t.y }; }, k);
    const there = (a: string, ms: number) => page.waitForFunction((a) => { const r = (window as any).__game.scene.getScene('Room'); return r.walkArea === a && r.puppet?.container?.active; }, a, { timeout: ms, polling: 'raf' });
    const go = await tagAt('A10');
    if (go) await page.mouse.click(go.x, go.y);
    await there('A10', 20_000);
    const back = await tagAt('A09');
    const fading = await page.evaluate(() => (window as any).__game.scene.getScene('Room').cameras.main.fadeEffect.isRunning);
    if (back) await page.mouse.click(back.x, back.y);
    const ok = await there('A09', 10_000).then(() => true, () => false);
    if (!ok) problems.push(`A10: a door tag clicked during the fade-in (fading: ${fading}) never left the room`);
    console.log(`A10 fade-in click: ${ok ? 'back in A09' : 'stuck'} (clicked while fading: ${fading})`);
    await page.context().close();
  }

  // A click on a person: the cat walks over beside Poirot first, then the talk opens (Gloria, 2026-12-17).
  {
    const page = await open('A01');
    const before = await catPos(page);
    await page.mouse.click(640, 650); // John
    await page.waitForFunction(() => (window as any).__game.scene.getScene('Room').busy, undefined, { timeout: 15_000, polling: 'raf' });
    await sleep(700);
    const at = await catPos(page);
    await shoot(page, `A01-talk`);
    if (Math.hypot(at.x - before.x, at.y - before.y) < 50) problems.push(`A01: the cat did not walk over to John (at ${at.x},${at.y})`);
    console.log(`A01 talk: the cat walked from ${Math.round(before.x)},${Math.round(before.y)} to ${Math.round(at.x)},${Math.round(at.y)}`);
    await page.context().close();
  }

  const rows =[...SHOTS.map((s) => [s.file, s.line]), ['A09-leaving', 'A09: a click on the "Cavendish rooms" tag: the cat walks into Mary\'s door while the room fades out (300 ms).'], ['A10-entering', 'A10: the cat comes out of the matching door toward the camera while the room fades in.'], ['A10-leaving', 'A10: back out through Mary\'s door, the room fading.'], ['A09-entering', 'A09: the cat comes out of Mary\'s door again, the matching one.'], ['A01-talk', 'A01: a click on John: the cat walks over to Poirot\'s side, then the talk opens and Poirot steps beside John.']];
  writeFileSync(`${OUT}/index.html`, `<!doctype html><meta charset="utf-8"><title>Stage 2B: walk-grid doubts</title>
<style>body{font:18px/1.5 Georgia,serif;max-width:1480px;margin:2rem auto;padding:0 1rem;color:#222}img{width:100%;border:1px solid #999}h2{margin:2rem 0 .3rem}p{margin:.2rem 0 .6rem}</style>
<h1>Stage 2B: the walk-grid doubts, in the built game</h1>
<p>Each picture: the room in the built game, the cat at the stand, the path it walked in cyan (a straight cyan line up is the jump it would make). Door tags are the plain stage 2B version; stage 5 gives them the mahogany arch. A dimmed tag with a lock is a door not open yet.</p>
${rows.map(([f, l]) => `<h2>${f}</h2><p>${l}</p><img src="${f}.webp" alt="${f}">`).join('\n')}
`);
} finally {
  await browser.close();
  try { process.kill(-server.pid!); } catch { /* gone */ }
}
console.log(problems.length ? `walkshots: ${problems.length} problems\n${problems.join('\n')}` : 'walkshots: ok');
process.exit(problems.length ? 1 : 0);
