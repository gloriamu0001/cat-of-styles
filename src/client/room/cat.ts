// The cat in a room: click or tap anything and the cat goes there in a fitting way; it rests when left alone. Owner: lane A.
import * as Phaser from 'phaser';
import type { Ability, Action, GameState, PublicContent } from '../../shared/content.ts';
import { actions, glow } from '../../shared/engine.ts';
import { drawPlaceholder, placeholder } from '../art/placeholder.ts';
import { oneAnimation, type CatState } from '../cat/mood.ts';
import { makeCatSprite, type CatSprite } from '../cat/Sprite.ts';
import { t } from '../i18n.ts';
import { anchorOf, current, drawDepth, inDoorway, pick, planWalk, runner, same, startAt, threshold, type Door, type Goal, type Kept, type Room as WalkRoom } from '../movement.ts';
import { isTouch } from '../platform.ts';
import { catSpot, FIGURES, type Box, type Hotspot, type Layout } from '../rooms.ts';
import { playCues } from '../ui/CuePlayer.ts';
import { chip } from '../ui/Chip.ts';
import { clueGlow, type ClueGlow, type GlowState } from '../ui/ClueGlow.ts';
import { doorTag } from '../ui/DoorTag.ts';
import { skipButton } from '../ui/icons.ts';
import { PILL } from '../ui/Menu.ts';
import { K, UI, px } from '../ui/styles.ts';
import { WALKS } from '../walk/index.ts';
import { Walker } from '../walk/Walker.ts';
import type { Room } from '../scenes/Room.ts';
import { PAGE_DEPTH, toPage, viewOf } from './camera.ts';
import { pageOffset, tagClear, tagSpot } from './view.ts';
import { hintedItems } from './hinted.ts';
import { keyTarget } from './keys.ts';
import { warmFind } from '../prefetch.ts';
import { stepLabel, stepLabels, stepRow, stepsEnd, stepTo } from './steps.ts';

export const CAT = { file: 'images/character/crumpet.png', ...FIGURES.cat };
export type Use = Extract<Action, { type: 'use' }>;
/** The spec's gilt (#B8924A), kept here: ui/styles.ts belongs to another lane. */
const GILT = 0xb8924a;
/** The fade between rooms (spec "Doors"). */
export const FADE_MS = 300;
/** Door tags sit above the people's click zones (0.9), so a door click beats a person standing in front of it (2B.3). */
const TAG_DEPTH = 0.95;
/** The things' click boxes in each room scene: a door tag's tap zone never lies on one (stage 5d; a tap there would leave the room). */
const hotspots = new WeakMap<Phaser.Scene, Box[]>();

/** What a room hands the cat and the people in it. */
export interface RoomCtx {
  scene: Phaser.Scene & { busy: boolean };
  pub: PublicContent;
  state: GameState;
  layout: Layout;
  /** What the cat can use here: each findable hotspot with its offered uses. */
  here: { h: Hotspot; uses: Use[] }[];
  /** `shots`: the animation each use plays (oneAnimation), when the walk planned them. */
  use: (h: Hotspot, uses: Use[], shots?: (CatState | undefined)[]) => Promise<void>;
  travel: (area: string) => Promise<void>;
}

/**
 * Something a click can send the cat to: an item, a door or a person, and what happens when it arrives. The box is what a
 * click picks (none for a person: their own zone takes the click). `key` names it across a refresh (the item id, the
 * door, the person); a floor click has none.
 */
type Target = Box & { goal: Goal; key?: string; abilities?: Ability[]; then?: () => Promise<void>; edge?: boolean; name?: string };

/** The cat figure of each scene, for `catAt`, `catTalk` and `catVisit`; `sprite` is the drawn cat (none for the still picture). */
const cats = new WeakMap<Phaser.Scene, { obj: Phaser.GameObjects.Container | Phaser.GameObjects.Image; sprite?: CatSprite; go: (t: Target) => void; leaving: () => boolean }>();
/** The cat's walk in through the door, per scene: settles once it stands in the room (or at once without one). */
const walkIns = new WeakMap<Phaser.Scene, Promise<void>>();
/** Settles once the cat has walked in (stage 8, decision 18: the room's first-visit remark plays after the walk-in). */
export const catIn = (scene: Phaser.Scene): Promise<void> => walkIns.get(scene) ?? Promise.resolve();

/** Where the cat was when its room last shut down, so it stays put across `scene.restart()`; reset by a new night. */
let kept: Kept = { night: -1, exits: {} };

/**
 * The cat, and one pointer handler for the room: a click on an item, a door or the floor sends the cat there. Returns
 * what draws the hotspots (their glows and the door tags) for a state: Room calls it at once and again on each refresh.
 */
export function mountCat(ctx: RoomCtx): (ctx: RoomCtx) => void {
  const { pub, state, layout } = ctx;
  const scene = ctx.scene as Room;
  const night = state.actStartedAt[1] ?? 0; // set once, when the night starts
  if (kept.night !== night) kept = { night, exits: {} }; // Restart or Play again: forget the last night's places
  const room: WalkRoom | undefined = WALKS[state.area];
  let shots: (CatState | undefined)[] | undefined; // what the last planned walk left for the abilities to play
  let shotsFor = ''; // the abilities `shots` was planned for
  let items: Target[] = [];
  let doors: Target[] = [];
  let shut: Target[] = [];
  let targets: Target[] = [];
  let glows: ClueGlow[] = [];
  let rest: GlowState[] = []; // each glow's state when not hovered
  let hovered: Target | undefined;
  let nameTag: Phaser.GameObjects.Container | undefined; // the hovered thing's name (spec "Cues")
  let leaving = false; // walking out through a door: clicks wait for the next room
  let entering = false; // coming in through a door: the walk goes on under an overheard scene

  const doorGoal = (d: Door): Goal => { const a = room ? anchorOf(room, d) : { x: d.x + d.w / 2, y: d.y + d.h }; return { x: a.x, y: a.y }; };
  const layer = (ctx: RoomCtx) => {
    const { state, here } = ctx;
    if (!scene.textures.exists(layout.background)) for (const { h } of here) drawPlaceholder(scene, h.x, h.y, placeholder(h.w, h.h, h.label ?? ''));
    // Doors lead out only where the engine offers the trip (core only).
    const trips = new Set(actions(pub, state, { coreOnly: true }).flatMap((a) => (a.type === 'travel' ? [a.area] : [])));
    items = here.map(({ h, uses }): Target => ({
      x: h.x, y: h.y, w: h.w, h: h.h, key: h.item, abilities: uses.map((u) => u.ability),
      name: t(pub.evidence.find((e) => e.id === h.item)?.name ?? h.label ?? h.item),
      goal: room?.grid.items[h.item] ?? { x: h.x + h.w / 2, y: h.y + h.h },
      then: () => ctx.use(h, uses, shotsFor === uses.map((u) => u.ability).join() ? shots : undefined),
    }));
    const all = room?.doors ?? [];
    const open = all.filter((d) => trips.has(d.to));
    doors = open.map((d): Target => ({
      x: d.x, y: d.y, w: d.w, h: d.h, goal: doorGoal(d), key: `door:${d.key ?? d.to}`, edge: !inDoorway(room!, d),
      then: async () => {
        kept.exits[state.area] = d;
        kept.via = d;
        let gone = false;
        try {
          await leave(d);
          if (!scene.busy) { await ctx.travel(d.to); gone = true; } // else the clock, a hint or the Map took the room meanwhile: no trip
        } finally { // the room never stays black or deaf to clicks
          leaving = false;
          if (!gone) {
            kept.via = undefined;
            scene.cameras.main.resetFX();
            if (walker && room) void walker.walkTo([anchorOf(room, d)]); // back out of the doorway
          }
        }
      },
    }));
    // A door the cat cannot use yet (a closed room, a later act) says why in the cat's voice (door:shut:<room>, else door:shut), so a click there is never silent.
    shut = all.filter((d) => !trips.has(d.to))
      .map((d): Target => ({ x: d.x, y: d.y, w: d.w, h: d.h, goal: doorGoal(d), key: `shut:${d.key ?? d.to}`, edge: !inDoorway(room!, d), then: () => playCues(scene, pub, pub.cues[`door:shut:${d.to}`] ?? pub.cues['door:shut'] ?? []) }));
    targets = items; // they glow; a door has its tag instead (spec "Cues": never a glow)
    // Decision 10 (engine glow): bright until in the notebook with its current state seen, else off; a thing Poirot's firm hint points at glows steadily until found.
    const pointed = hintedItems(pub, state);
    rest = targets.map((t): GlowState => { const g = glow(pub, state, t.key!); return g === 'off' ? 'off' : pointed.includes(t.key!) ? 'steady' : 'breathe'; });
    // A ring round the middle of the thing (the boards' small ovals), not round its whole click box.
    glows = targets.map((t, i) => clueGlow(scene, t.x + t.w / 2, t.y + t.h / 2, Math.min(t.w, 200) + 16, Math.min(t.h, 220) + 16, rest[i]));
    for (const g of glows) g.image.setDepth(0.5);
    // Keyboard play (review fix S16): each thing the cat can use is a Tab stop; Enter sends the cat as a click would.
    for (const tg of targets) keyTarget(scene, scene.add.rectangle(tg.x, tg.y, tg.w, tg.h).setOrigin(0).setAlpha(0).setDepth(0.4).setName(`key:${tg.key}`), () => { if (!leaving) send(tg); });
    hotspots.set(scene, items.map(({ x, y, w, h }) => ({ x, y, w, h })));
    const keep = tagRoom(scene); // after the glows: the tags keep clear of them
    for (const [d, i] of all.map((d, i) => [d, i] as const)) {
      if (ONE_TAG[state.area]?.includes(d.key ?? d.to)) continue; // review fix S13: the room's other door names it already
      const tg = trips.has(d.to) ? doors.find((x) => x.key === `door:${d.key ?? d.to}`)! : shut.find((x) => x.key === `shut:${d.key ?? d.to}`)!;
      placeTag(scene, d, t(tagOf(pub.areas.find((a) => a.id === d.to), !trips.has(d.to)) ?? d.to), !trips.has(d.to), () => { if (!scene.busy && !leaving) send(tg); }, i, keep, anchorOf(room!, d).edge);
    }
    hovered = undefined;
    nameTag?.destroy();
    nameTag = undefined;
    if (!walker && obj) { const at = catSpot(layout, scene.catAt); obj.setPosition(at.x, at.y); } // a cat that does not walk sits by the item it used
  };
  // A door in its doorway first (2B.3: doors beat what stands in front of them), then items within a finger's reach.
  // An edge exit has no doorway, only floor: its tag alone takes the click.
  const hit = (p: { x: number; y: number }, reach: number) => pick([...doors, ...shut].filter((d) => !d.edge), p, 0) ?? pick(items, p, reach);

  // The cat: where it was in this room, else at the door back to the room it came from, else at the grid's start.
  const start = room && startAt(room, state.area, night, kept, room.grid.start, kept.area ? WALKS[kept.area] : undefined);
  const spot = start?.cat ?? catSpot(layout, scene.catAt);
  kept.via = undefined; // used: a later trip on the Map does not come out of a door by it
  const sprite = makeCatSprite(scene, spot.x, spot.y, CAT.w, CAT.h);
  scene.puppet = sprite; // Room.use plays the chosen ability on it
  const obj = sprite?.container.setDepth(drawDepth(spot.y)) ?? scene.fit(CAT.file, spot.x, spot.y, CAT.w, CAT.h, pub.intro.catName)?.setDepth(drawDepth(spot.y));
  const walker = room && sprite && start ? new Walker(scene, sprite, start.cat) : undefined; // else clicks act at once
  walkIns.delete(scene);

  // Coming in through a door: out of the doorway toward the camera, while the room fades in (spec "Doors").
  if (walker && start?.door) {
    const from = threshold(room!, start.door);
    walker.cat = { x: from.x, y: from.y, facing: from.x <= start.cat.x ? 1 : -1 };
    entering = true;
    walkIns.set(scene, walker.walkTo([start.cat]).then(() => undefined, () => undefined).finally(() => { entering = false; }));
    sprite!.container.setAlpha(0);
    scene.tweens.add({ targets: sprite!.container, alpha: 1, duration: FADE_MS });
    scene.cameras.main.fadeIn(FADE_MS);
  }

  /** Going out through `d`: the cat walks into the doorway while the room fades out. Resolves once the screen is dark. */
  const leave = (d: Door) => new Promise<void>((done) => {
    leaving = true;
    if (walker && room) void walker.walkTo([threshold(room, d)]);
    const cam = scene.cameras.main;
    const event = Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE;
    let over = false;
    const end = () => { if (over) return; over = true; cam.off(event, end); walker?.stop(); done(); };
    cam.once(event, end);
    scene.time.delayedCall(FADE_MS + 50, end); // a lost fade event must never hang the room
    cam.fadeOut(FADE_MS); // Camera.fadeOut forces the fade: it replaces the entrance's fade-in if that still runs
  });

  // A click mid-walk turns the cat; two quick clicks open one card (runner, movement.ts).
  const go = runner<Target>(
    (t) => {
      const plan = oneAnimation(walker ? planWalk(room!, walker.cat, t.goal) : [], t.abilities ?? []);
      shots = plan.shots;
      shotsFor = (t.abilities ?? []).join();
      if (t.name && t.abilities) stepRow(scene, t.name, stepLabels(plan.steps, t.abilities)); // the cat's bubble with its steps (5.5)
      return plan.steps;
    },
    async (s) => {
      if (s.kind === 'walk') return walker!.walkTo(s.path);
      stepTo(scene, stepLabel(s.kind));
      if (s.kind === 'jump') await walker!.jump(s.jump);
      else if (!walker?.hurry) await sprite!.play(s.kind); // a second click skips the approach animation too
    },
    () => { walker?.stop(); stepsEnd(scene); },
  );

  // A second click on the target the cat walks to: the rest of the walk lands at once. Floor targets (no key) never match.
  // A refresh during the walk draws new targets: on arrival the cat acts on the target of the same key as it is now.
  const live = (t: Target) => (t.key?.startsWith('person:') ? t : current(t, [...items, ...doors, ...shut]));
  let toward: Target | undefined;
  let doing: Target | undefined;
  const send = (t: Target) => {
    if (same(t, doing)) return; // its actions run already
    if (same(t, toward)) return void walker?.skip();
    if (walker) walker.hurry = false;
    toward = t;
    if (t.abilities && t.key) warmFind(scene, pub, t.key); // its card's close-up and voices, while the cat walks (speed plan, fix 4)
    go({ ...t, then: async () => {
      if (toward === t) toward = undefined;
      doing = t;
      try { await live(t)?.then?.(); } finally { if (doing === t) { doing = undefined; stepsEnd(scene); } } // gone since (no longer offered): nothing
    } });
  };
  if (obj) cats.set(scene, { obj, sprite, go: send, leaving: () => leaving });
  if (obj) keyTarget(scene, obj, () => { if (!leaving) void scene.meow(); }); // the meow by keyboard (S16)
  const at = (p: Phaser.Input.Pointer) => ({ x: p.worldX, y: p.worldY });
  const hover = (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
    const t = scene.busy || over.length > 0 ? undefined : hit(at(p), UI.touch / 2);
    const item = t && targets.includes(t) ? t : undefined;
    if (item !== hovered) { // the strong ring and the name in a small tag on the thing under the pointer; the others as they were
      const was = targets.indexOf(hovered!), now = targets.indexOf(item!);
      hovered = item;
      if (was >= 0) glows[was].set(rest[was]); // only these two change: a reset would restart every breath at once
      if (now >= 0) glows[now].set('strong');
      nameTag?.destroy();
      nameTag = item?.name ? tagOver(scene, item) : undefined;
    }
    if (!over.length) scene.input.setDefaultCursor(t ? 'pointer' : 'default'); // the system arrow; a hand over a target (a button keeps its own)
  };
  // Pointer down answers at once: a small gilt ring where it landed, and a free cat turns toward it (a busy room gets the ring too).
  const down = (p: Phaser.Input.Pointer) => {
    ring(scene, p.worldX, p.worldY);
    sprite?.wake();
    if (scene.busy || leaving || !sprite) return;
    const facing = p.worldX < sprite.container.x ? -1 : 1;
    sprite.facing = facing;
    if (walker) walker.cat = { ...walker.cat, facing };
  };
  const onCat = (x: number, y: number, touch = UI.touch) => { // the small cat still takes a finger: at least UI.touch square
    const b = obj?.getBounds();
    return !!b && Math.abs(x - b.centerX) <= Math.max(b.width * 0.8, touch) / 2 && Math.abs(y - b.centerY) <= Math.max(b.height * 0.8, touch) / 2;
  };
  const up = (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
    // A card, a prompt, a door tag or a button: not for the cat. A person's zone is, where it covers the cat's own body:
    // there a tap is the meow, and the person's zone lets it through (onCatBody).
    if (over.length > 0 && !(over.every((o) => o.name.startsWith('person:')) && onCat(p.worldX, p.worldY, 0))) return;
    if (scene.busy || leaving) return;
    // The meow call (decision 15): the cat's own body beats the box it sits by; its finger-sized margin does not.
    if (onCat(p.worldX, p.worldY, 0)) return void scene.meow();
    const exact = hit(at(p), 0);
    if (!exact && onCat(p.worldX, p.worldY)) return void scene.meow();
    send(exact ?? hit(at(p), UI.touch / 2) ?? { ...at(p), w: 0, h: 0, goal: at(p) });
  };
  const frame = (_t: number, delta: number) => walker?.update(delta, !scene.busy || entering);
  // The glows breathe by themselves (ui/ClueGlow.ts); a phone has no hover.
  if (!isTouch()) scene.input.on(Phaser.Input.Events.POINTER_MOVE, hover);
  scene.input.on(Phaser.Input.Events.POINTER_DOWN, down);
  scene.input.on(Phaser.Input.Events.POINTER_UP, up);
  scene.events.on(Phaser.Scenes.Events.UPDATE, frame);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
    scene.input.off(Phaser.Input.Events.POINTER_MOVE, hover);
    if (!isTouch()) scene.input.setDefaultCursor('default'); // no hand left over on the next screen
    scene.input.off(Phaser.Input.Events.POINTER_DOWN, down);
    scene.input.off(Phaser.Input.Events.POINTER_UP, up);
    scene.events.off(Phaser.Scenes.Events.UPDATE, frame);
    cats.delete(scene);
    if (walker) Object.assign(kept, { area: state.area, cat: walker.cat });
  });
  return layer;
}

/**
 * Where door tags may sit in `scene` (stage 5d), in room pixels: the view less a margin from every screen edge (12 CSS
 * px on a phone, 24 on a desktop), and what they never cover: the things' click boxes, the clue glows (the things' and the sniff spots'), the plaque, the menu and Skip's corner.
 */
export function tagRoom(scene: Phaser.Scene): { safe: Box; avoid: Box[] } {
  const v = viewOf(scene), k = 1 / v.zoom, m = (K > 1 ? 12 : 24) * scene.scale.displayScale.x * k;
  const { width: cw, height: ch } = scene.scale.gameSize, o = pageOffset(cw, ch);
  const canvas = (x: number, y: number, w: number, h: number): Box => ({ x: v.x + x * k, y: v.y + y * k, w: w * k, h: h * k });
  const skip = skipButton(scene, () => undefined), s = skip.getBounds(); // Skip shows only while the cat speaks: its corner stays clear
  skip.destroy();
  const plate = (scene as Room).plate?.getBounds();
  return {
    safe: { x: v.x + m, y: v.y + m, w: v.w - 2 * m, h: v.h - 2 * m },
    avoid: [
      ...(hotspots.get(scene) ?? []),
      ...scene.children.list.filter((o) => o instanceof Phaser.GameObjects.Image && o.visible && o.texture.key.startsWith('ui:glow:')).map((o) => { // the things' and the sniff spots' (room/people.ts)
        const [w, h] = (o as Phaser.GameObjects.Image).texture.key.slice(8).split('x').map(Number), { x, y } = o as Phaser.GameObjects.Image;
        return { x: x - w / 2, y: y - h / 2, w, h };
      }),
      ...(plate ? [{ x: plate.x, y: plate.y, w: plate.width, h: plate.height }] : []),
      canvas(cw - PILL.right - PILL.w, 0, PILL.w + PILL.right, PILL.bottom + px(8)), // the menu, in the canvas's top-right corner
      canvas(s.x + o.x, s.y + o.y, s.width, s.height),
    ],
  };
}

/**
 * A door's tag (2B.3; ui/DoorTag.ts): the room it leads to, by its short name, inside its doorway (or its edge exit's
 * strip of floor), at its board size whatever the room's zoom, only while that door is in the picture. A bolted door is
 * dimmed with a lock. Never smaller than its board size (stage 5c): a name too wide for its door takes two rows (broken
 * where the tag is narrowest), then reaches past the door's box. An edge exit trimmed off the screen (the front edge on a
 * phone) slides towards the screen's edge. Every tag keeps `keep.safe`'s margin from the screen's edges and moves off
 * what it would cover (room/view.ts tagClear; the people are cleared once drawn, room/people.ts).
 */
/**
 * Doors whose tag is left out because another door of the same room names the same place (review fix S13): the hall's
 * second way to Emily's room. The door itself still takes a click. The passage's two "Cavendishes" doors keep both tags
 * (Gloria, 2026-12-17: they are two rooms).
 */
const ONE_TAG: Record<string, string[]> = { A01: ['A02-right'] };

/** A door's tag: why it never opens (A03's bolt) when it is shut and says so, else the room's short name. */
const tagOf = (a: { tag: string; shutTag?: string } | undefined, shut: boolean) => (shut && a?.shutTag) || a?.tag;

function placeTag(scene: Phaser.Scene, d: Door, name: string, locked: boolean, click: () => void, i: number, keep: { safe: Box; avoid: Box[] }, edge?: string) {
  const v = viewOf(scene), s = keep.safe, inset = 4; // screen pixels kept between the tag and its door's sides
  const maxW = Math.min(px(150), d.w * v.zoom - 2 * inset); // two rows where one is wider than its door
  const tag = doorTag(scene, 0, 0, name, click, { locked, maxW });
  const k = 1 / v.zoom, w = tag.width * k, h = tag.height * k, pad = inset / v.zoom;
  let { x, y } = d;
  if (edge === 'front') y = Math.min(y, s.y + s.h - d.h);
  if (edge === 'left') x = Math.max(x, s.x);
  if (edge === 'right') x = Math.min(x, s.x + s.w - d.w);
  const want = d.tag ? { x: d.tag.x + x - d.x, y: d.tag.y + y - d.y } : { x: x + d.w / 2, y: y + d.h / 2 };
  const inner = { x: x + pad, y: y + pad, w: d.w - 2 * pad, h: d.h - 2 * pad };
  if (!tagSpot(inner, v, Math.min(w, inner.w), Math.min(h, inner.h), want)) return void tag.destroy(); // the door is not in the picture: no tag (board 10)
  // A tag wider or taller than its door reaches past it, centred on it, kept inside the margin.
  const fw = Math.max(inner.w, w), fh = Math.max(inner.h, h);
  const box = { x: Math.min(Math.max(x + d.w / 2 - fw / 2, s.x), s.x + s.w - fw), y: Math.min(Math.max(y + d.h / 2 - fh / 2, s.y), s.y + s.h - fh), w: fw, h: fh };
  const at = tagSpot(box, s, w, h, want, px(120) / v.zoom) ?? tagSpot(box, s, w, h, want); // under the plaque and the menu where the door allows
  if (!at) return void tag.destroy();
  const door = { x, y, w: d.w, h: d.h };
  tag.setScale(k).setName(`door-tag:${d.key ?? d.to}`).setData('door', door).setData('to', d.to).setPosition(at.x, at.y)
    .setDepth(TAG_DEPTH + 0.001 * (i + 1)); // above the people's click zones: a door beats a person in front of it
  const placed = scene.children.list.filter((o) => o !== tag && o.name.startsWith('door-tag:') && o.active) as Phaser.GameObjects.Container[];
  const clear = tagClear(door, s, w, h, at, tapClear(tag, [...keep.avoid, ...placed.map(tapBox)]));
  tag.setPosition(clear.x, clear.y);
}

/** The locked door tags whose room `state` now offers the trip to show it open at once, with nothing else redrawn (a talk is on). */
export function unlockTags(scene: Phaser.Scene, pub: PublicContent, state: GameState): void {
  const trips = new Set(actions(pub, state, { coreOnly: true }).flatMap((a) => (a.type === 'travel' ? [a.area] : [])));
  for (const o of scene.children.list) if (o.name.startsWith('door-tag:') && trips.has(o.getData('to'))) (o.getData('unlock') as (() => void) | undefined)?.();
}

/** A placed door tag's box in the room. */
export const tagBox = (t: Phaser.GameObjects.Container): Box => ({ x: t.x - (t.width * t.scaleX) / 2, y: t.y - (t.height * t.scaleY) / 2, w: t.width * t.scaleX, h: t.height * t.scaleY });
/** A placed door tag's tap zone in the room: at least UI.touch square (ui/DoorTag.ts). */
export const tapBox = (t: Phaser.GameObjects.Container): Box => {
  const w = Math.max(t.width, UI.touch) * t.scaleX, h = Math.max(t.height, UI.touch) * t.scaleY;
  return { x: t.x - w / 2, y: t.y - h / 2, w, h };
};
/** `avoid` grown by the part of `tag`'s tap zone outside its drawn box, so placing the drawn box keeps the tap zone clear. */
export const tapClear = (tag: Phaser.GameObjects.Container, avoid: Box[]): Box[] => {
  const a = tagBox(tag), b = tapBox(tag), dx = (b.w - a.w) / 2, dy = (b.h - a.h) / 2;
  return avoid.map((o) => ({ x: o.x - dx, y: o.y - dy, w: o.w + 2 * dx, h: o.h + 2 * dy }));
};

/** The hovered thing's name in a small chip just above it, at its board size whatever the zoom; kept on screen. */
function tagOver(scene: Phaser.Scene, t: Target): Phaser.GameObjects.Container {
  const v = viewOf(scene), k = 1 / v.zoom;
  const c = chip(scene, 0, 0, t.name!).setScale(k).setDepth(TAG_DEPTH);
  const w = c.width * k, h = c.height * k;
  const x = Math.min(Math.max(t.x + t.w / 2 - w / 2, v.x + 8 * k), v.x + v.w - w - 8 * k);
  const above = t.y - h - 10 * k;
  return c.setPosition(x, above >= v.y + px(110) * k ? above : t.y + t.h + 10 * k);
}

/** A small gilt ring that widens and fades at (x, y): the click was heard. */
function ring(scene: Phaser.Scene, x: number, y: number) {
  const r = scene.add.circle(x, y, 18).setStrokeStyle(4, GILT).setDepth(PAGE_DEPTH - 1); // over the room, not on the page
  scene.tweens.add({ targets: r, scale: { from: 0.6, to: 1.6 }, alpha: { from: 1, to: 0 }, duration: 380, onComplete: () => r.destroy() });
}

/**
 * Sends the cat in `scene` to `goal` (a person's side, say), and runs `then` once it is there. `key` makes a second click
 * skip the walk. With no walking cat, `then` runs at once. While the cat walks out through a door, nothing.
 */
export function catVisit(scene: Phaser.Scene, key: string, goal: Goal, then: () => Promise<void> | void): void {
  const c = cats.get(scene);
  if (!c) return void then();
  if (c.leaving()) return;
  c.go({ x: 0, y: 0, w: 0, h: 0, goal, key, then: async () => { await then(); } });
}

/** Whether (x, y) in the scene is on the cat's own body (no finger margin): a tap there is the meow, over a person too. */
export function onCatBody(scene: Phaser.Scene, x: number, y: number): boolean {
  const b = cats.get(scene)?.obj;
  if (!b?.active) return false;
  const r = b.getBounds();
  return Math.abs(x - r.centerX) <= (r.width * 0.8) / 2 && Math.abs(y - r.centerY) <= (r.height * 0.8) / 2;
}

/** The cat's feet on screen, while one stands in the scene. */
export function catFeet(scene: Phaser.Scene): { x: number; y: number } | undefined {
  const c = cats.get(scene);
  return c?.obj.active ? { x: c.obj.x, y: c.obj.y } : undefined;
}

/**
 * The cat's head (the side it faces, at the top) on the page over the room, for bubbles and other things drawn there
 * (room/camera.ts); undefined when no cat stands in the scene.
 */
export function catAt(scene: Phaser.Scene): { x: number; y: number } | undefined {
  const c = cats.get(scene);
  if (!c?.obj.active) return undefined; // the scene has shut down since
  const b = c.obj.getBounds();
  return toPage(scene, { x: b.centerX + (c.sprite?.facing ?? 0) * b.width / 4, y: b.top });
}

/** While on, the cat plays its meow in a loop (the narrator speaks). */
export function catTalk(scene: Phaser.Scene, on: boolean): void {
  cats.get(scene)?.sprite?.talk(on);
}
