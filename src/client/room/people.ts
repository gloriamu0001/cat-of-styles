// The people in a room: each resident as a figure, Poirot by the door, the "…" bubble, and the overheard scene. Owner: lane C.
import * as Phaser from 'phaser';
import type { Cue, GameState, PublicContent } from '../../shared/content.ts';
import { portrait, sceneCues } from '../../shared/cues.ts';
import { characterArea, current, hasNew, smellId } from '../../shared/engine.ts';
import { act } from '../api.ts';
import { drawPlaceholder, placeholder } from '../art/placeholder.ts';
import { has } from '../assets.ts';
import { need } from '../loader.ts';
import { fontFor, getLanguage, t } from '../i18n.ts';
import { nextScene, peopleHere, personClick, sniffCues, topicCards } from '../roomScreen.ts';
import { FIGURES, figureScale, figureSize, pxPerCm, TALK_ORIGIN_X, type Box, type Point } from '../rooms.ts';
import { STANDS } from '../stands.ts';
import { askPoirot } from '../ui/Hint.ts';
import { playCues } from '../ui/CuePlayer.ts';
import { clueGlow } from '../ui/ClueGlow.ts';
import { paint } from '../ui/paint.ts';
import { PALETTE, px } from '../ui/styles.ts';
import { entry } from '../scenes/entry.ts';
import { POIROT_WALK_MS, type Room } from '../scenes/Room.ts';
import { redraw, tell, untilRedrawn } from '../scenes/roomFlow.ts';
import { showable, talk } from '../scenes/Talk.ts';
import { anchorOf, besideSpot, drawDepth, poirotSpot, threshold } from '../movement.ts';
import { WALKS } from '../walk/index.ts';
import { toPage, viewOf } from './camera.ts';
import { chip } from '../ui/Chip.ts';
import { isTouch } from '../platform.ts';
import { keyTarget } from './keys.ts';
import { tagClear } from './view.ts';
import { catFeet, catVisit, onCatBody, tagBox, tagRoom, tapBox, tapClear, type RoomCtx } from './cat.ts';

export const POIROT = { file: 'images/figure/poirot.png', ...FIGURES.poirot };

const hex = (s: string) => parseInt(s.slice(1), 16);
type Figure = Phaser.GameObjects.Image | Phaser.GameObjects.Container;
type Busy = Phaser.Scene & { busy: boolean };
const OVAL = { w: 220, h: 280 };
const figureFile = (id: string) => `images/figure/${id}.png`;
const talkFile = (id: string) => `images/figure/${id}-talk.png`;
const asBox = (r: Phaser.Geom.Rectangle) => ({ x: r.x, y: r.y, w: r.width, h: r.height });

/** Overheard scenes that were refused or threw this session; they do not start by themselves again. */
const failed = new Set<string>();
/** The drawn figure of each person, per scene; reset by each mountPeople. */
const figures = new WeakMap<Phaser.Scene, Map<string, Figure>>();

/** Each person here as a figure with a "…" when they have something new, Poirot by the door, and the overheard scene armed. */
export function mountPeople(ctx: RoomCtx): void {
  const { pub, state } = ctx;
  const room = ctx.scene as Room;
  const drawn = new Map<string, Figure>();
  figures.set(room, drawn);
  room.poirot = undefined; // until drawn: the last room's figure is gone
  const ids = peopleHere(pub, state);
  const poirot = !room.poirotHidden && characterArea(pub, state, 'poirot') === state.area; // hidden: the intro walks him in
  const files = [...ids, ...(poirot ? ['poirot'] : [])]
    .flatMap((id) => (has(figureFile(id)) ? [figureFile(id), talkFile(id)] : id === 'poirot' ? [] : [portrait(id)]))
    .filter((f) => has(f) && !room.textures.exists(f));
  // Not after a restart or a refresh; drawn late (its figures loading), it still joins the room's redrawable layer.
  const draw = () => { if (figures.get(room) === drawn) room.collect(() => drawPeople(ctx, drawn, ids, poirot)); };
  if (!files.length) return draw();
  void need(room, files).then(draw);
}

function drawPeople(ctx: RoomCtx, drawn: Map<string, Figure>, ids: string[], poirot: boolean) {
  const { pub, state, layout } = ctx;
  const room = ctx.scene as Room;
  const name = (id: string) => pub.characters.find((c) => c.id === id)?.name ?? id;
  // Poirot at his own place (R2): by the door he came in at after a meow (walking in from its threshold), else by the
  // room's door. A click on him plays the hint, as the Hint button does.
  if (poirot) {
    // Review fix M7: his stand never covers anyone here, nor the cat (phones), whatever door he came in by.
    const others = ids.flatMap((id) => { const at = STANDS[state.area]?.[id]; return at ? [personBox(room, id, at)] : []; });
    const by = room.poirotAt = poirotStand(room, room.poirotAt ?? layout.door, others);
    const from = room.poirotFrom;
    room.poirotFrom = undefined;
    room.poirot = room.textures.exists(figureFile('poirot'))
      ? figureImage(room, 'poirot', by, catFeet(room)?.x ?? 960, state.area)
      : room.fit(POIROT.file, by.x, by.y, POIROT.w, POIROT.h, t(name('poirot')));
    if (room.poirot) {
      room.poirot.setDepth(drawDepth(by.y)); // people and the cat draw in order of their feet (2B.1)
      drawn.set('poirot', room.poirot);
      clickPoirot(room, room.poirot, state.area);
      nameOnHover(room, room.poirot, t(name('poirot')), () => asBox(room.poirot!.getBounds()));
      if (from) walkIn(room, room.poirot, from, by, POIROT_WALK_MS);
    }
  }
  for (const id of ids) {
    const at = STANDS[state.area]?.[id];
    if (!at) continue; // no spot measured: not drawn (the test keeps every position measured)
    // People face Poirot, whose questions they answer (plan 2.8); without him, the cat.
    const face = room.poirot?.x ?? catFeet(room)?.x ?? 960;
    drawn.set(id, room.textures.exists(figureFile(id)) ? figureImage(room, id, at, face, state.area).setDepth(drawDepth(at.y)) : stand(room, id, at, t(name(id))));
    // Above the figure, under the cat; Phaser gives the click to this zone, not to the floor below. No zone for a person
    // who is not a target yet (the cook before S5): the click reaches the room as if she were not there.
    // Review fix S13: someone with nothing to say now (no topic, no show, nothing to sniff) is inert too, Alfred apart (M7).
    const withPoirot = { ...state, poirot: state.area }, open = personClick(state, id);
    const live = !open || !('talk' in open) || id === 'alfred' || topicCards(pub, withPoirot, id).length > 0 || showable(pub, withPoirot, id).length > 0;
    const click = live ? open : undefined;
    const box = drawn.get(id)!.getBounds(); // the figure as drawn, at its true size
    // Every person has a zone, for their first name on hover or tap (review fix M7). One who is no target yet (the cook
    // before S5) is inert: no hand, and a click on them does nothing at all (S13), rather than walk the cat to the floor.
    const zone = room.add.zone(box.x, box.y, box.width, box.height).setOrigin(0).setDepth(0.9).setName(`person:${id}`).setInteractive({ useHandCursor: !!click });
    nameOnHover(room, zone, t(name(id)), () => asBox(box));
    const goPerson = (p?: Phaser.Input.Pointer) => {
      if (room.busy || !click) return;
      if (p && onCatBody(room, p.worldX, p.worldY)) return; // a tap on the cat in front of their legs is the meow (room/cat.ts)
      // The cat walks over first, to Poirot's side (Gloria, 2026-12-17); the talk or the scene starts when it is there.
      const goal = besideSpot(asBox(box), room.poirot?.active ? asBox(room.poirot.getBounds()) : undefined, catFeet(room)?.x ?? 960);
      catVisit(room, `person:${id}`, goal, () => ('scene' in click ? playCues(room, pub, sceneCues(pub, click.scene)) : openTalk(room, id)));
    };
    zone.on('pointerup', goPerson);
    if (click) keyTarget(room, zone, () => goPerson());
    // A sniffed person's feet go still once their current smell is in the notebook (review, lane A "Nice"; rule 2).
    if (open && 'talk' in open && sniffCues(pub, state, id).length && !smelled(pub, state, id)) sniffSpot(room, pub, sniffCues(pub, state, id), id, asBox(box), at);
    if (click && hasNew(pub, state, id)) dots(room, figureTop(room, id)!);
  }
  const id = nextScene(pub, state);
  if (id && !failed.has(id)) listen(room, pub, id);
  clearTags(room, [...drawn.values()].map((f) => asBox(f.getBounds())));
}

/** A person's figure box at their stand, before it is drawn (their figure file's size there, else a standard 180 by 470). */
function personBox(room: Room, id: string, at: Point): Box {
  const f = figureFile(id);
  const src = room.textures.exists(f) ? room.textures.get(f).getSourceImage() as { width: number; height: number } : undefined;
  const size = src ? figureSize({ w: src.width, h: src.height }, at.y) : { w: 180, h: 470 };
  return { x: at.x - size.w / 2, y: at.y - size.h, w: size.w, h: size.h };
}

/** Poirot's width where he stands (his figure file's, else FIGURES.poirot's). */
function poirotWidth(room: Room, y: number): number {
  const src = room.textures.exists(figureFile('poirot')) ? room.textures.get(figureFile('poirot')).getSourceImage() as { width: number; height: number } : undefined;
  return src ? figureSize({ w: src.width, h: src.height }, y).w : POIROT.w;
}

/**
 * Review fix M7: Poirot's stand in this room. The spot he would take (`want`: by the door he came in at, or by the room's
 * door) if his figure there covers nobody and not the cat; else the nearest spot along the same floor line that does
 * (people kept 24 px apart, the cat 40 px), inside the picture. Each room's spots are fixed by its people's stands, so he
 * stands in the same place each time.
 */
export function poirotStand(room: Room, want: Point, people: Box[]): Point {
  const w = poirotWidth(room, want.y), feet = catFeet(room);
  const cat = feet ? { x: feet.x - CAT_HALF, w: 2 * CAT_HALF } : undefined;
  const free = (x: number) => people.every((b) => x + w / 2 + 24 <= b.x || x - w / 2 - 24 >= b.x + b.w)
    && (!cat || x + w / 2 + 40 <= cat.x || x - w / 2 - 40 >= cat.x + cat.w);
  const lo = 100 + w / 2, hi = 1820 - w / 2;
  if (free(want.x)) return want;
  for (let d = 20; d < 1920; d += 20) for (const x of [want.x - d, want.x + d]) if (x >= lo && x <= hi && free(x)) return { x, y: want.y };
  return want; // a room too full: where he was asked to stand
}
const CAT_HALF = 60;

/** The first-name chip of the figure under the pointer (desktop), or for 1.6 s after a tap (touch). One per room. */
const nameChips = new WeakMap<Phaser.Scene, Phaser.GameObjects.Container>();
function nameOnHover(room: Room, obj: Phaser.GameObjects.GameObject, label: string, box: () => Box) {
  const show = () => {
    nameChips.get(room)?.destroy();
    const v = viewOf(room), k = 1 / v.zoom, b = box();
    const c = chip(room, 0, 0, label).setScale(k).setDepth(0.97).setName('name-chip');
    const w = c.width * k, h = c.height * k;
    const x = Math.min(Math.max(b.x + b.w / 2 - w / 2, v.x + 8 * k), v.x + v.w - w - 8 * k);
    const above = b.y - h - 8 * k;
    c.setPosition(x, above >= v.y + px(70) * k ? above : b.y + 12 * k); // on the head when the top of the screen cuts it
    nameChips.set(room, c);
    room.layer.push(c);
    return c;
  };
  const hide = () => { nameChips.get(room)?.destroy(); nameChips.delete(room); };
  if (isTouch()) obj.on('pointerdown', () => { const c = show(); room.time.delayedCall(1600, () => { if (nameChips.get(room) === c) hide(); }); });
  else obj.on('pointerover', show).on('pointerout', hide);
  obj.once(Phaser.GameObjects.Events.DESTROY, hide);
}

/** Door tags never cover people (stage 5c, A4): a tag on someone (or on another tag) moves elsewhere by its doorway (room/view.ts). */
function clearTags(room: Room, people: Box[]) {
  const { safe, avoid } = tagRoom(room);
  const tags = room.children.list.filter((o) => o.name.startsWith('door-tag:') && o.getData('door')) as Phaser.GameObjects.Container[];
  for (const [i, tag] of tags.entries()) { // each clear of the people, the rest it keeps clear of, and the tags placed before it
    const door = tag.getData('door') as Box, { w, h } = tagBox(tag);
    const at = tagClear(door, safe, w, h, { x: tag.x, y: tag.y }, tapClear(tag, [...people, ...avoid, ...tags.slice(0, i).map(tapBox)])); // its tap zone clear too
    tag.setPosition(at.x, at.y);
  }
}

/** Whether the person's current smell is in the notebook already (its glow is off then, decision 10). */
function smelled(pub: PublicContent, state: GameState, id: string): boolean {
  const sniff = pub.characters.find((c) => c.id === id)?.sniff ?? [];
  const now = current(sniff, state);
  return !!now && state.notebook.includes(smellId(id, sniff.indexOf(now)));
}

/**
 * Sniffing a person (decision 9): a clue spot on the floor by their feet, not a talk row. A click walks the cat to that
 * person's feet (on its own side of them), the sniff clip plays, the cat says what it smells ("Sniff, sniff: …"), and the
 * smell goes in the notebook. Its zone sits over the person's, so it takes the click.
 */
function sniffSpot(room: Room, pub: PublicContent, cues: Cue[], id: string, box: { x: number; y: number; w: number; h: number }, feet: Point) {
  const w = Math.max(90, box.w * 0.7), h = 46;
  clueGlow(room, feet.x, feet.y - 6, w, h, 'breathe').image.setDepth(drawDepth(feet.y) + 0.0001); // round the shoes, over the figure
  const spot = room.add.zone(feet.x - w / 2, feet.y - 6 - h / 2, w, h).setOrigin(0).setDepth(0.92).setName(`sniff:${id}`).setInteractive({ useHandCursor: true });
  keyTarget(room, spot, () => spot.emit('pointerup'));
  spot.on('pointerup', () => {
      if (room.busy) return;
      const goal = besideSpot(box, undefined, catFeet(room)?.x ?? 960); // the person's feet, not Poirot's
      catVisit(room, `person:${id}:sniff`, goal, async () => { // "person:" keys run on arrival (room/cat.ts live)
        if (room.busy) return;
        room.busy = true;
        let out: Awaited<ReturnType<typeof act>> | undefined;
        try {
          if (room.puppet) { room.puppet.facing = feet.x < room.puppet.container.x ? -1 : 1; await room.puppet.play('sniff'); }
          out = await act({ type: 'smell', person: id }).catch(() => undefined);
          await playCues(room, pub, cues);
          if (out) await tell(room, pub, out);
        } finally {
          room.busy = false;
          if (out) redraw(room);
        }
      });
    });
}

/**
 * `fig` walks from `from` to `to` in `ms`, growing or shrinking with the depth, and faces where it goes. It tweens one even
 * scale, not displayWidth and displayHeight: those are measured on the current texture, and Poirot's talking picture (wider,
 * same height) swaps in while he still walks, which squeezed him to 278/344 of his width for good (D9).
 */
function walkIn(room: Room, fig: Phaser.GameObjects.Image, from: Point, to: Point, ms: number): Promise<void> {
  const figure = room.textures.exists(fig.texture.key) && fig.texture.key.startsWith('images/figure/');
  fig.setPosition(from.x, from.y).setFlipX(to.x > from.x);
  if (figure) fig.setScale(figureScale(from.y));
  return new Promise((done) => {
    room.tweens.add({ targets: fig, x: to.x, y: to.y, ...(figure ? { scale: figureScale(to.y) } : {}), duration: ms, ease: 'Sine.easeOut', onComplete: () => done() });
    room.time.delayedCall(ms + 100, () => done()); // a killed tween never hangs the caller
  });
}

/** A click on Poirot walks the cat to a free spot beside him, as for anyone (Gloria, 2026-12-17), then plays the hint, as the Hint button does. */
function clickPoirot(room: Room, poirot: Phaser.GameObjects.Image, area: string) {
  const go = () => {
    if (room.busy) return;
    const box = asBox(poirot.getBounds()), catX = catFeet(room)?.x ?? 960, rows = WALKS[area]?.grid.rows;
    catVisit(room, 'person:poirot', rows ? poirotSpot(rows, box, catX) : besideSpot(box, undefined, catX), () => askPoirot(room));
  };
  poirot.setInteractive({ useHandCursor: true }).on('pointerup', go);
  keyTarget(room, poirot, go);
}

/**
 * Each room's light on the people in it (step 5.4, Should 6): a faint tint toward the colour of the room's floor where
 * they stand, a little darker in a dark room. Measured on assets/images/room/A01 to A10.png (floor band, y 700 to 1000).
 */
export const ROOM_TINT: Record<string, number> = {
  A01: 0xf9f7f5, A02: 0xeddedd, A03: 0xeee2de, A04: 0xf6e8e2, A05: 0xeeddda,
  A06: 0xefe1d9, A07: 0xf9e9e3, A08: 0xfffcec, A09: 0xece2d8, A10: 0xeadbd9,
};

/** A soft dark ellipse, the figure's contact shadow, painted once. */
const shadowKey = (scene: Phaser.Scene) => paint(scene, 'ui:contact-shadow', 256, 64, (c) => {
  const g = c.createRadialGradient(128, 32, 0, 128, 32, 128);
  g.addColorStop(0, 'rgba(12,8,6,.75)');
  g.addColorStop(0.55, 'rgba(12,8,6,.4)');
  g.addColorStop(1, 'rgba(12,8,6,0)');
  c.setTransform(1, 0, 0, 0.25, 0, 24); // a circle squashed to the floor
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 256);
});

/** A figure file at its true size for the room camera, feet at `at`, turned toward x `face` (files face left), tinted for the room, on a soft contact shadow. */
function figureImage(scene: Phaser.Scene, id: string, at: Point, face: number, area: string): Phaser.GameObjects.Image {
  const img = scene.add.image(at.x, at.y, figureFile(id)).setOrigin(0.5, 1);
  const size = figureSize({ w: img.width, h: img.height }, at.y);
  img.setDisplaySize(size.w, size.h);
  const tint = ROOM_TINT[area];
  if (tint) img.setTint(tint);
  // The shadow follows its figure (Poirot steps beside a speaker) and draws just under it.
  const shadow = scene.add.image(at.x, at.y, shadowKey(scene));
  const follow = () => {
    shadow.setPosition(img.x, img.y - 3).setDisplaySize(img.displayWidth * 1.1, img.displayWidth * 0.22).setDepth(img.depth - 0.00001);
  };
  follow();
  scene.events.on(Phaser.Scenes.Events.UPDATE, follow);
  img.once(Phaser.GameObjects.Events.DESTROY, () => { scene.events.off(Phaser.Scenes.Events.UPDATE, follow); shadow.destroy(); });
  return img.setFlipX(face > at.x);
}

/**
 * A talk starts: Poirot steps beside the speaker, on the side he stands, and the two face each other. He stays there
 * (Room.poirotAt) until the cat leaves the room. Nothing when either is not drawn here.
 */
export function poirotBeside(scene: Phaser.Scene, speaker: string): Promise<void> {
  const room = scene as Room;
  const fig = figures.get(room)?.get(speaker);
  const p = room.poirot;
  if (speaker === 'poirot' || !fig?.active || !p?.active) return Promise.resolve();
  const b = fig.getBounds();
  // Beside the speaker on the side he stands; if he would cover someone else there, the other side; if both, he stays (M7).
  const rest = [...(figures.get(room)?.entries() ?? [])].filter(([k, f]) => k !== speaker && k !== 'poirot' && f.active).map(([, f]) => asBox(f.getBounds()));
  const at = (side: number) => Phaser.Math.Clamp(b.centerX + side * (b.width / 2 + p.displayWidth / 2 + 10), 100, 1820);
  const clear = (x: number) => rest.every((o) => x + p.displayWidth / 2 + 10 <= o.x || x - p.displayWidth / 2 - 10 >= o.x + o.w);
  const first = p.x >= b.centerX ? 1 : -1;
  const side = clear(at(first)) ? first : clear(at(-first)) ? -first : 0;
  if (!side) { p.setFlipX(b.centerX > p.x); if (fig instanceof Phaser.GameObjects.Image) fig.setFlipX(p.x > b.centerX); return Promise.resolve(); }
  const x = at(side);
  const y = b.bottom;
  room.poirotAt = { x, y };
  // One even scale, as in walkIn: his talking picture swaps in during this step.
  p.setDepth(drawDepth(y));
  p.setFlipX(b.centerX > x);
  if (fig instanceof Phaser.GameObjects.Image) fig.setFlipX(x > b.centerX);
  // Resolves once he stands still, so the topic list is placed by where he ends, not where he was (review fix M6).
  return new Promise<void>((done) => {
    room.tweens.add({ targets: p, x, y, ...(room.textures.exists(figureFile('poirot')) ? { scale: figureScale(y) } : {}), duration: 450, ease: 'Sine.easeInOut', onComplete: () => done() });
    room.time.delayedCall(550, () => done()); // a killed tween never holds the talk
  });
}

/** Until lane I draws the figures: the portrait in a gold oval on a small stand, in the figure's box. */
function stand(scene: Phaser.Scene, id: string, at: Point, label: string): Phaser.GameObjects.Container {
  const h = pxPerCm(at.y) * 163; // Poirot's height (163 cm), as a figure would be drawn here
  const top = -h;
  const cy = top + OVAL.h / 2;
  const parts: Phaser.GameObjects.GameObject[] = [
    scene.add.rectangle(0, top + OVAL.h, 12, h - OVAL.h - 14, hex(PALETTE.wallDark)).setOrigin(0.5, 0),
    scene.add.rectangle(0, -14, 80, 14, hex(PALETTE.wallDark)).setOrigin(0.5, 0).setStrokeStyle(2, hex(PALETTE.gold)),
  ];
  const file = portrait(id);
  if (scene.textures.exists(file)) parts.push(scene.add.image(0, cy, oval(scene, file)));
  else parts.push(...drawPlaceholder(scene, -OVAL.w / 2, top, placeholder(OVAL.w, OVAL.h, label))); // the cook, until lane I
  parts.push(scene.add.ellipse(0, cy, OVAL.w, OVAL.h).setStrokeStyle(4, hex(PALETTE.gold)));
  return scene.add.container(at.x, at.y, parts).setDepth(drawDepth(at.y));
}

/** The portrait cut to an oval once, as its own texture. A canvas clip, because Phaser 4's geometry masks are Canvas-only. */
function oval(scene: Phaser.Scene, file: string): string {
  const key = `oval:${file}`;
  if (scene.textures.exists(key)) return key;
  const src = scene.textures.get(file).getSourceImage() as CanvasImageSource & { width: number; height: number };
  const tex = scene.textures.createCanvas(key, OVAL.w, OVAL.h)!;
  const c = tex.getContext();
  c.beginPath();
  c.ellipse(OVAL.w / 2, OVAL.h / 2, OVAL.w / 2, OVAL.h / 2, 0, 0, Math.PI * 2);
  c.clip();
  const s = Math.max(OVAL.w / src.width, OVAL.h / src.height); // cover the oval, centred
  c.drawImage(src, (OVAL.w - src.width * s) / 2, (OVAL.h - src.height * s) / 2, src.width * s, src.height * s);
  tex.refresh();
  return key;
}

/** A faint "…" that breathes over a person who has a core line not heard yet. */
function dots(scene: Phaser.Scene, top: Point) {
  const text = scene.add.text(0, 0, '…', { fontFamily: fontFor(getLanguage()), fontSize: 54, color: PALETTE.wallDark }).setOrigin(0.5);
  const w = text.width + 40;
  const h = text.height + 8;
  text.setY(-h / 2);
  const plate = scene.add.graphics().fillStyle(hex(PALETTE.cream), 0.6).fillRoundedRect(-w / 2, -h, w, h, 18);
  const bubble = scene.add.container(top.x, top.y - 20, [plate, text]).setDepth(0.85).setAlpha(0.25);
  scene.tweens.add({ targets: bubble, alpha: 0.8, duration: 1300, yoyo: true, repeat: -1 });
}

/** The overheard scene starts by itself on the first frame the room is free. A paused room (an open panel) waits. */
function listen(scene: Busy, pub: PublicContent, id: string) {
  const tick = () => {
    if (scene.busy) return;
    scene.events.off(Phaser.Scenes.Events.UPDATE, tick);
    void overhear(scene, pub, id);
  };
  scene.events.on(Phaser.Scenes.Events.UPDATE, tick);
  untilRedrawn(scene, () => scene.events.off(Phaser.Scenes.Events.UPDATE, tick));
}

/**
 * The cat overhears the scene: its speakers who stand elsewhere walk in for it (R4) and back out after, it plays through
 * the cue player, then whatever it set off, and the room redraws.
 */
async function overhear(scene: Busy, pub: PublicContent, id: string) {
  scene.busy = true;
  let guests: Guest[] = [];
  try {
    const out = await act({ type: 'overhear', scene: id }).catch(() => undefined);
    if (!out) return void failed.add(id); // refused: the redraw must not start it again every frame
    guests = await walkInFor(scene as Room, pub, id);
    await entry(scene, pub, out, id);
    await Promise.all(guests.map((g) => walkIn(scene as Room, g.fig, g.fig, g.door, GUEST_WALK_MS)));
    for (const g of guests) g.fig.destroy();
    guests = [];
    await tell(scene, pub, out, id);
  } catch (e) {
    failed.add(id);
    throw e;
  } finally { // an error never leaves the room deaf to clicks
    for (const g of guests) if (g.fig.active) g.fig.destroy();
    scene.busy = false;
    redraw(scene);
  }
}

/** How long a scene's speaker takes to walk in from a door, and back out. */
const GUEST_WALK_MS = 1100;
type Guest = { fig: Phaser.GameObjects.Image; door: Point };

/**
 * R4: each speaker of scene `id` who is not drawn in its room walks in from the door nearest their spot (their stand in
 * this room, else a free spot along the floor line), so the bubbles have someone to come from. Resolves once they stand.
 */
async function walkInFor(room: Room, pub: PublicContent, id: string): Promise<Guest[]> {
  const sc = pub.scenes.find((x) => x.id === id);
  const drawn = figures.get(room);
  if (!sc || !drawn) return [];
  const ids = [...new Set(sc.beats.flatMap((b) => (b.speaker ? [b.speaker] : [])))].filter((p) => !drawn.get(p)?.active && has(figureFile(p)));
  const missing = ids.map(figureFile).filter((f) => !room.textures.exists(f));
  await need(room, missing);
  const walk = WALKS[sc.area];
  if (!room.sys.isActive() || !walk?.doors.length) return [];
  const guests: Guest[] = [];
  for (const [k, p] of ids.entries()) {
    if (!room.textures.exists(figureFile(p))) continue;
    const at = STANDS[sc.area]?.[p] ?? { x: Math.min(1700, Math.max(220, 1240 + (k - (ids.length - 1) / 2) * 320)), y: 880 };
    const d = walk.doors.slice().sort((a, b) => Math.abs(anchorOf(walk, a).x - at.x) - Math.abs(anchorOf(walk, b).x - at.x))[0];
    const out = threshold(walk, d), door = { x: out.x, y: Math.min(out.y, 1080) };
    const fig = figureImage(room, p, at, catFeet(room)?.x ?? 960, sc.area).setDepth(drawDepth(at.y));
    drawn.set(p, fig);
    guests.push({ fig, door });
    void walkIn(room, fig, door, at, GUEST_WALK_MS);
  }
  if (guests.length) await new Promise<void>((r) => room.time.delayedCall(GUEST_WALK_MS, () => r()));
  return guests;
}

/** The top centre of that person's figure in the room, Poirot included; undefined when not drawn there or gone. */
function figureTop(scene: Phaser.Scene, speaker: string): { x: number; y: number } | undefined {
  const fig = figures.get(scene)?.get(speaker);
  if (!fig?.active) return undefined;
  const b = fig.getBounds();
  return { x: b.centerX, y: b.top };
}

/** The top centre of that person's figure on the page over the room (bubbles, talk lists; room/camera.ts). */
export function figureAt(scene: Phaser.Scene, speaker: string): { x: number; y: number } | undefined {
  const p = figureTop(scene, speaker);
  return p && toPage(scene, p);
}

/** Opens the talk with a person: topic cards beside them, over the room. */
export function openTalk(scene: Phaser.Scene, speaker: string): void { void talk(scene as Busy, speaker); }

/** The person's figure shows its talking pose while `on`, when that pose exists; otherwise nothing changes. */
export function figureTalk(scene: Phaser.Scene, speaker: string, on: boolean): void {
  const fig = figures.get(scene)?.get(speaker);
  const idle = figureFile(speaker);
  const talking = talkFile(speaker);
  if (!(fig instanceof Phaser.GameObjects.Image) || !fig.active || ![idle, talking].includes(fig.texture.key) || !scene.textures.exists(talking)) return;
  // His body stays put (D9). Phaser mirrors a flipped picture round its middle, not its origin, so a flipped one takes 1 - x.
  // shortcut: the origin is set here only, so a flip while the talking picture shows would undo it; nothing flips then today.
  const x = TALK_ORIGIN_X[speaker] ?? 0.5;
  fig.setTexture(on ? talking : idle).setOrigin(on ? (fig.flipX ? 1 - x : x) : 0.5, 1);
}
