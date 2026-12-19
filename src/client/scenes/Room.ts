import * as Phaser from 'phaser';
import { startMusic } from '../music.ts';
import type { Ability, GameState, PublicContent } from '../../shared/content.ts';
import { actions, current, poirotBusy, poirotHere, route, waitsForPoirot } from '../../shared/engine.ts';
import { act, getState, latestState, type Reply } from '../api.ts';
import { drawPlaceholder, placeholder } from '../art/placeholder.ts';
import { has, url } from '../assets.ts';
import { heard } from '../plan.ts';
import { noticeText, roomFiles } from '../roomScreen.ts';
import { layoutFor, postAll, type Hotspot, type Layout } from '../rooms.ts';
import { CAT, catAt, catFeet, catIn, mountCat, type RoomCtx, type Use } from '../room/cat.ts';
import { figureAt, mountPeople, POIROT } from '../room/people.ts';
import { playCues } from '../ui/CuePlayer.ts';
import { PILL } from '../ui/Menu.ts';
import { notify } from '../ui/Notice.ts';
import { offline } from '../ui/Offline.ts';
import { plaque } from '../ui/Plaque.ts';
import { showSteps, STEPS_AGAIN, type Step } from '../ui/Steps.ts';
import { K, UI, PALETTE, px } from '../ui/styles.ts';
import { fontFor, getLanguage, t } from '../i18n.ts';
import { roomCameras, toPage, viewOf } from '../room/camera.ts';
import { newFind } from '../room/found.ts';
import { stepLabel, stepsEnd, stepTo } from '../room/steps.ts';
import type { Point } from '../movement.ts';
import { ABILITY_STATE, type CatState } from '../cat/mood.ts';
import { loadCatAnim, type CatSprite } from '../cat/Sprite.ts';
import { entry } from './entry.ts';
import { arrive, LAYER_GONE, newlyOpen, primeOpen, redraw, ROOM_DRAWN, tell, untilRedrawn } from './roomFlow.ts';
import type { IntroEnd } from './Opening.ts';
import { sound, steps, walkTo } from './Event.ts';
import { anchorOf, threshold, type Point as WalkPoint } from '../movement.ts';
import { WALKS } from '../walk/index.ts';
import { touchWords } from '../platform.ts';

export { has };
/** The cat's meow (decision 15; CC0, assets/sounds/CREDITS.md). */
export const MEOW = 'sounds/meow.mp3';

/** One room: its picture, a hotspot per item, the cat and Poirot, and its name. The menu bar (Hud) holds the rest. */
export class Room extends Phaser.Scene {
  /** What refresh destroys and draws again; the hotspot half of it comes from room/cat.ts (mountCat). */
  layer: Phaser.GameObjects.GameObject[] = [];
  relayer?: (ctx: RoomCtx) => void;
  /** The hotspot the cat last used; the cat sits on the floor spot nearest it. Kept across restarts, cleared on travel. */
  catAt?: string;
  busy = false;
  /** Where Poirot stands in his room `poirotArea`: by the door he came in at, or beside the person he talked to (room/people.ts). Kept while he stays there. */
  poirotAt?: Point;
  poirotArea?: string;
  /** Where Poirot walks in from on his next drawing (the nearest door's threshold, after a meow); cleared once drawn. */
  poirotFrom?: Point;
  walkArea?: string;
  /** A trip's hops (the state before each, and its reply) and the whole trip's reply: what plays once the new room is drawn (decision 18). */
  arriving?: { hops: { before: GameState; out: Reply }[]; out: Reply };
  /** The notices heard in this room visit (plan.ts `heard`): each once until the cat leaves. */
  heardHere = new Set<string>();
  /** An event's steps are on screen (EV1's sounds, EV2 under the bed): Poirot is busy then (decision 15). */
  playing = false;
  /** The drawn cat; none when its sheets are missing (then the still picture stands in, without walking). */
  puppet?: CatSprite;
  /** Poirot's figure when he stands here (drawn by mountPeople). */
  poirot?: Phaser.GameObjects.Image;
  /** The room's plaque (a phone's talk list hides it meanwhile). */
  plate?: Phaser.GameObjects.Container;
  /** The hotspots the cat can use now (the quick steps point at one). */
  findable: Hotspot[] = [];
  /** While the intro's live part waits to start, Poirot is not drawn yet: he walks in once the room is up. */
  poirotHidden = false;

  constructor() { super('Room'); }

  preload() {
    // A phone waits for this room only; the rest come from the background fetch once the room is drawn (main.ts).
    const files = [CAT.file, POIROT.file, ...roomFiles(this.registry.get('content') as PublicContent, undefined, K > 1)];
    for (const f of files) if (has(f) && !this.textures.exists(f)) this.load.image(f, url(f));
    loadCatAnim(this);
  }

  async create() {
    this.puppet = undefined;
    this.cameras.main.resetFX(); // a door's fade-out ends here; the cat's entrance fades in again (room/cat.ts)
    this.busy = true; // until drawn, so the game clock does not play a queued card over a half-built room
    const pub = this.registry.get('content') as PublicContent;
    const reply = await getState().catch(() => undefined);
    if (!reply) return offline(this);
    const { state } = reply;
    const layout = layoutFor(pub, state.area);
    if (this.walkArea !== state.area) { // any travel: the room's sounds are heard afresh
      this.heardHere.clear();
      this.walkArea = state.area;
    }
    if (this.poirotArea !== state.poirot) { // Poirot moved (a meow, an act): he stands by the door of his new room
      this.poirotAt = undefined;
      this.poirotArea = state.poirot;
    }
    primeOpen(pub, state); // what is open when a night is first drawn is no news later (S12)
    const areaName = pub.areas.find((a) => a.id === state.area)?.name ?? state.area;
    const intro = (this.sys.settings.data as { intro?: IntroEnd } | undefined)?.intro;
    this.sys.settings.data = {}; // once: a restart or a later visit does not play the intro again
    this.poirotHidden = !!intro;
    if (!intro) startMusic(); // play is on: the background music fades in (music.ts); again changes nothing

    const picture = this.textures.exists(layout.background); // never loaded (missing file): the placeholder, not Phaser's empty box
    if (picture) this.add.image(0, 0, layout.background).setOrigin(0).setDisplaySize(1920, 1080);
    else drawPlaceholder(this, 0, 0, placeholder(1920, 1080, '')); // the plaque names the room

    // The painting covers the screen (room/camera.ts). The plaque sits in the screen's top-left corner at its board size,
    // whatever the zoom; a new shape of screen puts it, and the door tags, back in place.
    const plate = this.plate = plaque(this, 0, 0, t(areaName)).setDepth(1.5); // acts are hidden gates: no act line (round 9, D1)
    const corner = () => { const v = viewOf(this); plate.setScale(1 / v.zoom).setPosition(v.x + px(K > 1 ? 10 : 20) / v.zoom, v.y + px(K > 1 ? 10 : 18) / v.zoom); };
    roomCameras(this, state.area, () => { corner(); if (!this.busy) void this.refresh(); });
    corner();
    this.relayer = undefined;
    this.layer = [];
    this.build(pub, state, layout);
    this.busy = false;
    this.events.emit(ROOM_DRAWN);
    const again = () => void this.steps(true); // Settings, "Show the steps again"
    this.game.events.on(STEPS_AGAIN, again);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(STEPS_AGAIN, again));
    await this.enter(pub, intro);
  }

  /**
   * What plays once the room is drawn (decision 18 and the game design check): the cat walks in, then for each room of
   * the trip its first-visit remark (or the event whose call it answered), then what the trip set off (finds, notices,
   * events); a waiting scene starts by itself once the room is free (room/people.ts). With no trip: the quick steps, once.
   */
  async enter(pub: PublicContent, intro?: IntroEnd): Promise<void> {
    const trip = this.arriving;
    this.arriving = undefined;
    if (!trip) {
      if (intro) { await this.intro(pub, intro); startMusic(); } // the music waits for the intro's last line
      return this.steps();
    }
    this.busy = true;
    try {
      await catIn(this);
      for (const { before, out } of trip.hops) await arrive(this, pub, before, out);
      await tell(this, pub, trip.out);
    } finally {
      this.busy = false;
      redraw(this);
    }
  }

  /**
   * The intro's live part (7c to 9g, `intro:live`): Poirot walks up from the gallery end and stops beside the cat, facing
   * it, and the two talk in bubbles. Skip (in the film or here) ends in the same place: Poirot beside the cat, play next.
   */
  async intro(pub: PublicContent, end: IntroEnd): Promise<void> {
    const walk = this.walkArea ? WALKS[this.walkArea] : undefined;
    const feet = catFeet(this) ?? { x: 960, y: 880 };
    const side = feet.x + INTRO_GAP <= 1500 ? 1 : -1; // right of the cat: on its left in A09 the far door's tag sits over his head
    this.poirotAt = { x: Phaser.Math.Clamp(feet.x + side * INTRO_GAP, 120, 1800), y: feet.y };
    this.poirotArea = this.walkArea;
    const gallery = walk?.doors.find((d) => d.to === 'A01');
    if (end === 'live' && walk && gallery) { const f = threshold(walk, gallery); this.poirotFrom = { x: f.x, y: Math.min(f.y, 1080) }; }
    this.poirotHidden = false;
    await this.refresh();
    const face = () => {
      const p = this.poirot;
      if (!p?.active) return;
      p.setFlipX(feet.x > p.x);
      if (this.puppet) this.puppet.facing = p.x < feet.x ? -1 : 1;
    };
    if (end === 'skipped') return face();
    await new Promise<void>((r) => this.time.delayedCall(POIROT_WALK_MS + 100, () => r()));
    // His picture may load late, so the walk can start late: wait until he has stopped (at most 3 s more).
    for (let n = 0; n < 30 && (!this.poirot?.active || this.tweens.isTweening(this.poirot)); n++) await new Promise<void>((r) => this.time.delayedCall(100, () => r()));
    face();
    await playCues(this, pub, pub.cues['intro:live'] ?? []);
    face(); // a Skip mid-line can leave his talking picture's facing
  }

  /** The quick steps (decision 14) over this room, the first time (or again from Settings), with arrows at the real controls. */
  async steps(force = false): Promise<void> {
    const pub = this.registry.get('content') as PublicContent;
    const text = (n: number) => (pub.cues[`step:${n}`] ?? []).map((c) => t(c.text)).join(' ');
    const room = this.relayer ? layoutFor(pub, this.walkArea!) : undefined;
    const box = (h: Hotspot) => { const a = toPage(this, { x: h.x, y: h.y }), b = toPage(this, { x: h.x + h.w, y: h.y + h.h }); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; };
    const feet = catFeet(this) ?? { x: 960, y: 880 };
    // Step 1: John's winter drawer when it is here, else the usable clue nearest the cat (the passage's chest at a new game).
    const usable = room ? this.findable : [];
    const clue = usable.find((h) => /drawer/i.test(h.label ?? '') || h.item === 'E16')
      ?? usable.slice().sort((p, q) => Math.hypot(p.x + p.w / 2 - feet.x, p.y + p.h - feet.y) - Math.hypot(q.x + q.w / 2 - feet.x, q.y + q.h - feet.y))[0];
    // Found when step 2 shows: the figures (Poirot's too) are drawn once their pictures have loaded (room/people.ts).
    const person = () => figureAt(this, latestState() ? (pub.characters.find((c) => c.id !== 'poirot' && figureAt(this, c.id))?.id ?? 'poirot') : 'poirot');
    const cat = catAt(this);
    const off = (this.scale.gameSize.width - 1920) / 2; // the menu sits in the canvas's corner, past the page on a wide screen
    const at = () => { const p = person(); return p ? { x: p.x - 60, y: p.y, w: 120, h: 220 } : { x: 960, y: 600 }; };
    // Review fix S8: Show and the menu's other items are taught too; "Tap" on a touch screen; the Menu step is last and
    // a click on Menu itself opens it.
    const list: Step[] = [
      { text: text(1), at: clue ? box(clue) : { x: 960, y: 700 } },
      { text: text(2), at },
      { text: t('With Poirot beside a person, click Show something… to ask them about a find.'), at },
      { text: text(3), at: cat ? { x: cat.x - 60, y: cat.y - 10, w: 120, h: 130 } : { x: 960, y: 900 } },
      { text: t('Menu: Hint asks Poirot when you are stuck. Notebook keeps what you found; in its Timeline, red means two answers cannot both be true. Map shows the house, Characters who is who.'),
        at: { x: 1920 + off - PILL.right - PILL.w, y: PILL.bottom - px(52), w: PILL.w, h: px(52) }, through: true },
    ].filter((x) => x.text).map((x) => ({ ...x, text: touchWords(x.text) }));
    await showSteps(this, list, { force });
  }

  /** A click on the cat: the meow call (decision 15), when the room is free. */
  async meow(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try { await this.call(); } finally { this.busy = false; redraw(this); }
  }

  /**
   * The meow and what it brings (decision 15; the room is busy meanwhile): the clip, then Poirot walks in at the door
   * nearest the cat and stays, says his call line (`call:hint` before a hint) and what his coming set off plays
   * (a document read, a beat). Already here: the meow alone. Busy: the busy notice, nothing else. True when he is here after.
   */
  async call(opts: { hint?: boolean } = {}): Promise<boolean> {
    const pub = this.registry.get('content') as PublicContent;
    sound(MEOW);
    void this.puppet?.play('meow');
    const s = latestState() ?? (await getState()).state;
    if (poirotHere(s)) return true;
    const busy = poirotBusy(pub, s, this.playing);
    const out = busy ? undefined : await act({ type: 'call' }).catch(() => undefined);
    if (!out || out.refused) {
      notify(this, noticeText(pub, 'notice:busy'), { icon: 'clock', priority: 'call' });
      return false;
    }
    const walk = WALKS[out.state.area], feet = catFeet(this) ?? { x: 960, y: 880 };
    const door = walk?.doors.slice().sort((p, q) => Math.hypot(anchorOf(walk, p).x - feet.x, anchorOf(walk, p).y - feet.y) - Math.hypot(anchorOf(walk, q).x - feet.x, anchorOf(walk, q).y - feet.y))[0];
    if (walk && door) {
      const a = anchorOf(walk, door), from = threshold(walk, door);
      this.poirotFrom = { x: from.x, y: Math.min(from.y, 1080) };
      this.poirotAt = { x: Math.min(Math.max(a.x, 120), 1800), y: a.y };
    } else this.poirotAt = undefined;
    this.poirotArea = out.state.poirot;
    const was = this.busy;
    await this.refresh(); // draws him walking in (room/people.ts)
    this.busy = was;
    await new Promise<void>((r) => this.time.delayedCall(POIROT_WALK_MS, () => r()));
    await playCues(this, pub, pub.cues[opts.hint ? 'call:hint' : 'call:1'] ?? []);
    await tell(this, pub, out);
    return true;
  }

  /**
   * Redraws only what a state change can change (plan 2.5): the state pictures, the hotspots, the people and the call
   * prompt. The background, the name plate, the cat and its walker stay. A change of room draws the scene afresh.
   */
  async refresh(): Promise<void> {
    this.busy = true;
    const pub = this.registry.get('content') as PublicContent;
    const reply = await getState().catch(() => undefined);
    if (!this.sys.isActive() && !this.sys.isPaused()) return; // stopped meanwhile: its next create draws it
    if (!reply || reply.state.area !== this.walkArea || !this.relayer) return void this.scene.restart(); // offline shows there
    // Review decision D2: Poirot called elsewhere (act 3 from Dorcas's DO3) stays drawn until the talk closes; then he
    // walks out through the door toward his new room before the room is redrawn without him.
    if (this.poirot?.active && reply.state.poirot !== reply.state.area && this.poirotArea === reply.state.area) await this.poirotOut(pub, reply.state);
    if (!this.sys.isActive() && !this.sys.isPaused()) return;
    this.events.emit(LAYER_GONE);
    for (const o of this.layer) { this.tweens.killTweensOf(o); o.destroy(); }
    this.layer = [];
    this.build(pub, reply.state, layoutFor(pub, reply.state.area));
    this.busy = false;
  }

  /** Poirot walks out of the door on the way to his room (`s.poirot`), else the nearest one, and is gone (D2). */
  private async poirotOut(pub: PublicContent, s: GameState): Promise<void> {
    const p = this.poirot!, walk = WALKS[s.area];
    const hop = route(pub, s, s.poirot)[0];
    const door = walk?.doors.find((d) => d.to === hop)
      ?? walk?.doors.slice().sort((a, b) => Math.abs(anchorOf(walk, a).x - p.x) - Math.abs(anchorOf(walk, b).x - p.x))[0];
    this.poirotArea = s.poirot;
    this.poirotAt = undefined;
    if (!walk || !door) return;
    const to = threshold(walk, door);
    p.setFlipX(to.x > p.x);
    await new Promise<void>((done) => {
      this.tweens.add({ targets: p, x: to.x, y: Math.min(to.y, 1080), alpha: 0, duration: POIROT_WALK_MS * 1.3, ease: 'Sine.easeIn', onComplete: () => done() });
      this.time.delayedCall(POIROT_WALK_MS * 1.3 + 150, () => done());
    });
  }

  /** Runs `draw` and keeps what it added to the scene as the redrawable layer (refresh destroys it). */
  collect(draw: () => void): void {
    const before = new Set(this.children.list);
    draw();
    this.layer.push(...this.children.list.filter((o) => !before.has(o) && !this.layer.includes(o))); // a nested collect (people drawn at once) took some already
  }

  /** The redrawable layer for `state`: the state pictures, the hotspots and the cat's handlers, the people and the call prompt. */
  private build(pub: PublicContent, state: GameState, layout: Layout) {
    const offered = actions(pub, state, { coreOnly: true }).filter((a): a is Use => a.type === 'use');
    const here: { h: Hotspot; uses: Use[] }[] = []; // what the walking cat can notice
    const locked = waitsForPoirot(pub, state); // a desk only Poirot opens: clickable, with no use (Room.use says why)
    const ctx: RoomCtx = {
      scene: this, pub, state, layout, here,
      use: async (h, uses, shots) => { await this.use(pub, h, uses, shots); },
      travel: (area) => this.travel(area),
    };
    this.relayer ??= mountCat(ctx); // the cat and its click handlers: once per create, not in the layer
    this.collect(() => {
      for (const h of layout.hotspots) {
        const pic = current(h.pictures, state);
        if (h.under?.file) this.fit(h.under.file, h.under.x + h.under.w / 2, h.under.y + h.under.h, h.under.w, h.under.h, '');
        if (pic?.file) this.fit(pic.file, pic.x + pic.w / 2, pic.y + pic.h, pic.w, pic.h, '');
        const uses = offered.filter((a) => a.item === h.item);
        if (uses.length || locked.includes(h.item)) here.push({ h, uses }); // else not findable yet: nothing to click, nothing to give it away
      }
      this.findable = here.filter((x) => x.uses.length).map((x) => x.h);
      // The hotspot zones (room/cat.ts), then Poirot and the people's buttons (room/people.ts; figures still loading add themselves).
      this.relayer!(ctx);
      mountPeople(ctx);
    });
    if (state.accusation.ending) return; // the night is over: no notices
    // What the cat hears from here (decision 11): a call's creak, voices next door; each once while it stays in this room.
    // The creak itself repeats from the game clock (src/client/pace.ts).
    for (const key of heard(pub, state)) {
      if (this.heardHere.has(key)) continue;
      this.heardHere.add(key);
      notify(this, noticeText(pub, key), { icon: 'sound', priority: key.startsWith('notice:scene:') ? 'room' : 'call' });
    }
  }

  /** A picture fitted into a w by h box whose bottom centre is (x, y); a placeholder (and undefined) when the file is missing. */
  fit(file: string, x: number, y: number, w: number, h: number, label: string): Phaser.GameObjects.Image | undefined {
    if (!this.textures.exists(file)) return void drawPlaceholder(this, x - w / 2, y - h, placeholder(w, h, label));
    const img = this.add.image(x, y, file).setOrigin(0.5, 1);
    return img.setScale(Math.min(w / img.width, h / img.height));
  }

  /**
   * One click on a hotspot, once the cat is there (plan 2.8; Gloria, 2026-12-17): every use is posted at once, the card
   * opens at once, and the actions play under it, one after another. A click elsewhere during the walk stops it before
   * this runs, so nothing is posted.
   */
  async use(pub: PublicContent, h: Hotspot, uses: Use[], shots = uses.map((u) => ABILITY_STATE[u.ability])) {
    if (this.busy) return;
    this.busy = true;
    if (!uses.length) { // a locked desk without Poirot: the cat says why it needs him, and meows
      try { await playCues(this, pub, pub.cues[`locked:${h.item}`] ?? pub.cues.locked ?? []); await this.call(); } finally { this.busy = false; redraw(this); }
      return;
    }
    const out = await postAll(uses, (u) => act(u));
    if (!out) return redraw(this); // refused (409) or offline: redraw from the saved state
    this.catAt = h.item;
    const stop = this.play(h, shots, uses.map((u) => u.ability));
    await entry(this, pub, out, h.item);
    stop(); // the card is closed: no action starts after it
    if (out.added.includes(h.item)) await newFind(this, pub, out.state, h.item); // a passive notice: nothing waits (review fix M4)
    await tell(this, pub, out, h.item);
    redraw(this);
  }

  /**
   * Plays each use's animation in turn, the cat turned toward the item, and moves the cat's step row along; nothing
   * waits for it. Returns what stops it (the row goes too).
   */
  private play(h: Hotspot, shots: (CatState | undefined)[], abilities: Ability[] = []): () => void {
    let on = true;
    const cat = this.puppet;
    if (cat) {
      cat.facing = h.x + h.w / 2 < cat.container.x ? -1 : 1;
      void (async () => {
        for (const [i, shot] of shots.entries()) {
          if (!on) break;
          stepTo(this, stepLabel(abilities[i]));
          if (shot) await cat.play(shot);
        }
      })();
    }
    return () => { on = false; stepsEnd(this); };
  }

  /** The cat travels to `area` (the map, a door): every first visit on the way shows. A click while it travels does nothing (`busy`). */
  async travel(area: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const pub = this.registry.get('content') as PublicContent;
    const reply = await getState().catch(() => undefined);
    if (!reply) { this.cameras.main.resetFX(); return redraw(this); } // offline: the redraw shows it
    const { state } = reply;
    this.catAt = undefined;
    // Decision 18: nothing plays over the old room. The trips are posted, then the new room is drawn and plays them (enter).
    const hops: { before: GameState; out: Reply }[] = [];
    const out = await walkTo(pub, state, area, async (before, trip) => { hops.push({ before, out: trip }); });
    if (!out) { this.cameras.main.resetFX(); return redraw(this); } // refused or offline: redraw from the saved state
    this.arriving = { hops, out };
    redraw(this);
  }
}

/** How far from the cat Poirot stops in the intro (board px). */
const INTRO_GAP = 230;

/** How long Poirot takes to walk in from the door after a meow. */
export const POIROT_WALK_MS = 900;
