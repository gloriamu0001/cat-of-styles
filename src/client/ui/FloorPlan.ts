// The floor plan for the Map window (spec: Map; board Map): the painted map of Styles, both floors at once, with names
// and markers drawn in code.
import * as Phaser from 'phaser';
import type { Character, GameState, PublicContent } from '../../shared/content.ts';
import { characterArea, waiting } from '../../shared/engine.ts';
import { fontFor, getLanguage, labelWrap, t } from '../i18n.ts';
import { faceFile } from '../panels/face.ts';
import { floorOf, isOpen, MAP_AREA, MAP_SCALE, PLAN, planClick, type Pt, toScreen, toSheet } from '../plan.ts';
import { focusable } from './focus.ts';
import { icon, paint } from './paint.ts';
import { portrait } from './Portrait.ts';
import { hex, K, PALETTE, px, UI } from './styles.ts';

const PHONE = K > 1;

/** The painted map (Panel preloads it), drawn over the 3840 by 2160 sheet that PLAN's outlines use, at whatever size it is. */
export const MAP_PIC = 'images/map/map.png';
type Box = { x: number; y: number; w: number; h: number };
type Container = Phaser.GameObjects.Container;

const LOCK = 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3'; // the door tag's lock
const SHADE = { color: 0x1c140f, alpha: 0.42 }; // PALETTE.lockShade
const LEADER = 0x8a6a2e; // a deeper gilt than PALETTE.gilt, so a phone's leader lines read on the painting (round 3)
const vec = (pts: readonly Pt[]) => pts.map(([x, y]) => new Phaser.Math.Vector2(x, y));
const bounds = (pts: readonly Pt[]): Box => {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};

/** A lock icon of `size`, centred on (x, y), in `color`. */
const lock = (scene: Phaser.Scene, x: number, y: number, size: number, color: string) =>
  scene.add.image(x, y, paint(scene, `ui:maplock:${size}:${color}`, size, size, (c) => icon(c, LOCK, 0, 0, size, color, 2)));

/** Every character but Poirot who stands somewhere now: anyone busy in an event ('') is off the map (R5). */
const placed = (pub: PublicContent, s: GameState): Character[] => pub.characters.filter((c) => c.id !== 'poirot' && characterArea(pub, s, c.id));

/**
 * Draws the plan into `root` (the Window's container) over MAP_AREA: the painting, closed rooms shaded with a lock, the
 * cat's room outlined in gilt with the cat's head, each room's name, Poirot's and each person's face where they stand, a
 * waiting call's frame and the bolt on Emily's door to Cynthia's room. With `on.travel`, a click (or Enter) on an open
 * room travels there ("Not open yet." on a closed one). No face calls anyone (stage 8, 9b): the map shows where everyone
 * is. Draws no clue: the painting's walls and doors, names and markers only.
 */
export function drawPlan(scene: Phaser.Scene, root: Container, pub: PublicContent, s: GameState, on: { travel?: (area: string) => void; why?: string }, keyBottom = -Infinity): void {
  const font = fontFor(getLanguage());
  const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { root.add(o); return o; };
  if (scene.textures.exists(MAP_PIC)) {
    const k = scene.textures.get(MAP_PIC).getSourceImage().width / 3840; // picture pixels per sheet pixel
    add(scene.add.image(MAP_AREA.x, MAP_AREA.y, MAP_PIC).setOrigin(0).setScale(MAP_SCALE / k).setCrop(0, 0, 3840 * k, (MAP_AREA.h / MAP_SCALE) * k));
  }
  const rooms = PLAN.rooms.map((r) => ({ ...r, screen: r.points.map(toScreen) }));
  const shut = PLAN.shut.map((r) => ({ ...r, screen: r.points.map(toScreen) }));
  const g = add(scene.add.graphics());
  for (const r of [...rooms, ...shut]) if (!isOpen(pub, s, r.area)) g.fillStyle(SHADE.color, SHADE.alpha).fillPoints(vec(r.screen), true);
  { // across the door gap, like a bolt shot into its keeper
    const [x, y] = toScreen(PLAN.bolt.at);
    g.lineStyle(5, hex(PALETTE.ink)).lineBetween(x - 10, y, x + 10, y);
  }
  const call = waiting(pub, s)?.area;
  const named = rooms.filter((r) => r.label);
  const home = named.filter((r) => floorOf(r.area) === r.floor); // markers in one room per area: A01's in the hall
  for (const r of rooms.filter((x) => x.area === call)) g.lineStyle(6, hex(PALETTE.giltLight)).strokePoints(vec(r.screen), true);
  for (const r of rooms.filter((x) => x.area === s.area && x.area !== 'A08')) g.lineStyle(4, hex(PALETTE.gilt)).strokePoints(vec(r.screen), true);

  // A click on the sheet: travel, or "Not open yet." at the bottom of the closed room, under its name.
  let last: Phaser.GameObjects.Text | undefined;
  const names: { n: Phaser.GameObjects.Text; area: string }[] = []; // a click on a room's name is a click on the room
  const note = (area: string, at: Pt, text = t('Not open yet.')) => {
    last?.destroy();
    const r = named.find((x) => x.area === area);
    const b = r ? bounds(r.screen) : { x: at[0], y: at[1], w: 0, h: 0 };
    const n = last = add(scene.add.text(b.x + b.w / 2, b.y + b.h - 6, text, { fontFamily: font, fontSize: UI.text, color: PALETTE.ivory, backgroundColor: PALETTE.green, align: 'center', wordWrap: labelWrap(px(300)) })
      .setPadding(16, 8).setOrigin(0.5, 1));
    n.setX(Math.min(Math.max(n.x, MAP_AREA.x + n.width / 2), MAP_AREA.x + MAP_AREA.w - n.width / 2)); // kept on the map
    scene.time.delayedCall(1800, () => n.destroy());
  };
  // Review fix S12: every click on a room says something: it goes, or why it cannot (closed, here already, not just now).
  add(scene.add.zone(MAP_AREA.x, MAP_AREA.y, MAP_AREA.w, MAP_AREA.h).setOrigin(0).setInteractive({ useHandCursor: !!on.travel }))
    .on('pointerup', (p: Phaser.Input.Pointer) => {
      const at = p.positionToCamera(scene.cameras.main) as Phaser.Math.Vector2; // page position: the canvas is wider than the page
      const label = names.find((l) => l.n.active && l.n.getBounds().contains(at.x, at.y))?.area;
      const click = planClick(pub, s, ...toSheet([at.x, at.y]), label);
      if (!click) return; // the paper round the plan
      const area = 'travel' in click ? click.travel.at(-1)! : 'closed' in click ? click.closed : s.area;
      if ('here' in click) note(area, [at.x, at.y], t('I am here already.'));
      else if ('closed' in click) note(area, [at.x, at.y]);
      else if (on.travel) on.travel(area);
      else note(area, [at.x, at.y], on.why ?? t('Not just now.'));
    });

  // In each named room, centred on its label point and wrapping: a lock if closed, its name, then in the area's home room
  // the cat's head, Poirot's face and a face per person there.
  const people = placed(pub, s);
  const size = { name: PHONE ? UI.text : px(15), cat: px(40), face: px(30) };
  const outside: { n: Phaser.GameObjects.Text; r: (typeof named)[number] }[] = []; // a phone's names too big for their room
  const kept: Box[] = []; // a phone's names placed in their rooms
  for (const r of named) {
    const a = pub.areas.find((x) => x.id === r.area);
    if (!a) continue;
    const b = bounds(r.screen), open = isOpen(pub, s, a.id), wrap = Math.max(b.w - 16, 4 * size.name);
    const parts: { o: Phaser.GameObjects.Components.Transform; w: number; h: number; centred: boolean }[] = [];
    if (!open) parts.push({ o: add(lock(scene, 0, 0, size.name, PALETTE.ivory)), w: size.name, h: size.name, centred: true });
    const split = PHONE && a.id === 'A02'; // a phone names Emily's and Alfred's rooms apart, beside the plan (stage 5d item 4)
    const label = (text: string) => add(scene.add.text(0, 0, text, {
      fontFamily: font, fontStyle: 'italic', fontSize: PHONE ? UI.text : px(15), align: 'center', wordWrap: labelWrap(wrap),
      ...(open ? { color: PALETTE.ink, stroke: PALETTE.ivoryLight, strokeThickness: 6 } : { color: PALETTE.ivory, stroke: '#1c140f', strokeThickness: 4 }),
    }));
    const n = label(split ? t("Emily's room") : t(a.name));
    names.push({ n, area: a.id });
    // A name too big for its room shrinks to fit inside it, as on every screen (stage 5b, board 20; rule 9: no numbered key).
    // A phone never shrinks a name under the text minimum: it sits beside the plan instead, with a leader line (stage 5c).
    const fit = Math.min(1, (b.w - 8) / n.width, (b.h * 0.75) / n.height);
    if (split) outside.push({ n, r: { ...r, label: [r.label![0], 190] } }); // its leader runs above Cynthia's lock and markers
    else if (PHONE && fit < 1) outside.push({ n, r });
    else parts.push({ o: n.setScale(fit), w: n.displayWidth, h: n.displayHeight, centred: false });
    if (on.travel && open && a.id !== s.area && home.includes(r)) { // keyboard: Tab to a room, Enter travels
      const ring = add(scene.add.graphics().lineStyle(3, hex(PALETTE.gilt)).strokePoints(vec(r.screen), true).setVisible(false));
      const travel = on.travel;
      n.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: n, ring: (f) => ring.setVisible(f), act: () => travel(a.id) }));
    }
    if (s.area === a.id && home.includes(r)) {
      parts.push({ o: add(portrait(scene, 0, 0, faceFile('cat'), { w: size.cat })), w: size.cat, h: size.cat, centred: true });
    }
    const here = !home.includes(r) ? [] : [...(characterArea(pub, s, 'poirot') === a.id ? ['poirot'] : []), ...people.filter((c) => characterArea(pub, s, c.id) === a.id).map((c) => c.id)];
    for (const id of here) {
      const fc = add(portrait(scene, 0, 0, faceFile(id), { w: size.face }));
      parts.push({ o: fc, w: size.face, h: size.face, centred: true });
    }
    const gap = px(5);
    const place = () => {
      const rows: (typeof parts)[] = [[]];
      let width = 0;
      for (const p of parts) {
        if (width && width + p.w > Math.max(b.w - 16, outside.at(-1)?.n === n ? 0 : n.displayWidth)) { rows.push([]); width = 0; }
        rows.at(-1)!.push(p);
        width += p.w + gap;
      }
      const tall = (row: typeof parts) => Math.max(...row.map((p) => p.h));
      const [lx, ly] = toScreen(r.label!);
      let y = ly - (rows.reduce((h, row) => h + tall(row) + gap, 0) - gap) / 2;
      for (const row of rows) {
        let x = lx - (row.reduce((w, p) => w + p.w + gap, 0) - gap) / 2;
        for (const p of row) {
          const top = y + (tall(row) - p.h) / 2;
          p.o.setPosition(p.centred ? x + p.w / 2 : x, p.centred ? top + p.h / 2 : top); // names by their top left; the rest by their centre
          x += p.w + gap;
        }
        y += tall(row) + gap;
      }
    };
    place();
    // A phone's name over a name placed before it moves beside the plan too, and the room's markers centre again (stage 5c).
    const box = { x: n.x, y: n.y, w: n.displayWidth, h: n.displayHeight };
    if (PHONE && outside.at(-1)?.n !== n) {
      if (kept.some((k) => box.x < k.x + k.w && k.x < box.x + box.w && box.y < k.y + k.h && k.y < box.y + box.h)) {
        outside.push({ n, r });
        parts.splice(parts.findIndex((p) => p.o === n), 1);
        place();
      } else kept.push(box);
    }
    if (split) { // Alfred's room, A02's outline without a label: its leader starts at the room's middle
      const alfred = rooms.find((x) => x.area === 'A02' && !x.label)!, ab = bounds(alfred.points);
      outside.push({ n: label(t("Alfred's room")), r: { ...alfred, label: [ab.x + ab.w / 2, ab.y + ab.h / 2] } });
    }
  }
  // Beside the plan on the side of its floor nearest its room, at the room's height, top to bottom in the order of their
  // rooms, each with a leader to its room (Gloria, round 3: "at their respective locations"; never the opposite side).
  const leaders = add(scene.add.graphics());
  const below = { left: keyBottom, right: -Infinity }; // the left margin starts under the key (drawKey's bottom)
  for (const { n, r } of outside.sort((p, q) => toScreen(p.r.label!)[1] - toScreen(q.r.label!)[1])) {
    const floor = rooms.filter((x) => x.floor === r.floor).map((x) => bounds(x.screen));
    const lo = Math.min(...floor.map((b) => b.x)), hi = Math.max(...floor.map((b) => b.x + b.w));
    const [lx, ly] = toScreen(r.label!), side = lx < (lo + hi) / 2 ? 'left' : 'right';
    const room = side === 'left' ? lo - px(14) - (MAP_AREA.x + px(8)) : MAP_AREA.x + MAP_AREA.w - hi - px(14) - px(8);
    n.setWordWrapWidth(room, true).setAlign(side).setColor(PALETTE.ink).setStroke(PALETTE.ivoryLight, 6); // on the paper: ink (a closed room keeps its lock)
    const x0 = side === 'left' ? lo - px(14) - n.width : hi + px(14);
    const y = Math.max(ly - n.height / 2, below[side] + px(6));
    n.setPosition(x0, y);
    below[side] = y + n.height;
    const end = side === 'left' ? x0 + n.width + px(4) : x0 - px(4);
    leaders.lineStyle(3, LEADER).lineBetween(lx, ly, end, y + n.height / 2).fillStyle(LEADER).fillCircle(lx, ly, 5);
  }
}

/**
 * The key in the map's empty top left corner, on every screen (rule 9): what to click, then the two markers. `top` is
 * the y below the title.
 */
export function drawKey(scene: Phaser.Scene, root: Container, x: number, top: number, help: string | undefined): { box: Container; bottom: number } {
  const box = scene.add.container(0, 0);
  root.add(box);
  const font = fontFor(getLanguage()), w = toScreen([1200, 0])[0] - x; // up to the upper floor's left wall
  const style = { fontFamily: font, fontSize: UI.text, color: PALETTE.ink, wordWrap: labelWrap(w - 40) };
  let y = top;
  if (help) { // a phone's markers fill the corner down to the herb garden: the help goes under it, left of the kitchen (stage 5c)
    const [hy, hw] = PHONE ? [toScreen([0, 1190])[1], toScreen([690, 0])[0] - x] : [y, w];
    const h = scene.add.text(x, hy, help, { ...style, wordWrap: labelWrap(hw) });
    box.add(h);
    if (!PHONE) y += h.height + px(10);
  }
  const g = scene.add.graphics();
  box.add(g);
  const rows: [string, (cx: number, cy: number) => void][] = [
    [t('Where I am'), (cx, cy) => g.lineStyle(3, hex(PALETTE.gilt)).strokeRect(cx - 11, cy - 9, 22, 18)],
    [t('Not open yet.'), (cx, cy) => { g.fillStyle(SHADE.color, 0.8).fillRect(cx - 12, cy - 10, 24, 20); box.add(lock(scene, cx, cy, 16, PALETTE.ivory)); }],
  ];
  for (const [label, mark] of rows) {
    const l = scene.add.text(x + 40, y, label, style);
    box.add(l);
    mark(x + 14, y + Math.min(l.height, 28) / 2);
    y += l.height + px(6);
  }
  return { box, bottom: y };
}
