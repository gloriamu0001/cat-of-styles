// The Phaser stage for cue lists (spec: Speech): a speaker you can see talks in a bubble above and beside their head, a
// voice you can't see is a subtitle at the bottom with the speaker's oval portrait; long lines go in pages of at most 3
// bubble lines or 2 subtitle lines. A gold frame for a cue's own picture or clip, a band for titles, sounds, stage
// directions and tips. The speech standard (stage 5b, rules 10 and 11): Skip bottom right, or Enter; a click or tap, Space,
// or the left or right arrow key goes on. No go-on tag.
import * as Phaser from 'phaser';
import type { Cue, PublicContent } from '../../shared/content.ts';
import { holdSeconds, portrait, portraitName } from '../../shared/cues.ts';
import { drawPlaceholder, placeholder } from '../art/placeholder.ts';
import { has, url } from '../assets.ts';
import { voice, type Playing } from '../audio.ts';
import { need } from '../loader.ts';
import { warmCues } from '../prefetch.ts';
import { bubbleAt, cutsceneWaits, framed, placeOf, runCues, voicePath, type Stage } from '../cueRun.ts';
import { fontFor, getLanguage, t } from '../i18n.ts';
import { caption as captionText } from '../platform.ts';
import { faceFile } from '../panels/face.ts';
import { catAt, catTalk, tagBox } from '../room/cat.ts';
import { toPage } from '../room/camera.ts';
import { figureAt, figureTalk } from '../room/people.ts';
import { sound } from '../scenes/Event.ts';
import { bubble, bubbleStyle, type BubbleOptions } from './Bubble.ts';
import { button } from './Button.ts';
import { continueMark } from './Continue.ts';
import { skipButton } from './icons.ts';
import { MENU_AT } from './Menu.ts';
import { subtitle, subtitleStyle } from './Subtitle.ts';
import { MAX_LINES, pages } from '../speechPages.ts';
import { getWaitForMe } from '../prefs.ts';
import { UI, PALETTE, px, TEXT, TITLE_SERIF } from './styles.ts';

const BOX = { x: 320, y: 50, w: 1280, h: 720 };
const MID = { x: BOX.x + BOX.w / 2, y: BOX.y + BOX.h / 2 };
/** The folded menu's box (its pill is about 150 board px wide), which bubbles keep clear of. */
const MENU_BOX = { left: MENU_AT.right - px(190), bottom: MENU_AT.cy + px(34) };
const hex = (s: string) => parseInt(s.slice(1), 16);
/** Caption style in the chosen language's font; upright, as all reading text (stage 5b, rule 2). */
const caption = (color: string, width = 1400, fontSize = UI.text): Phaser.Types.GameObjects.Text.TextStyle =>
  ({ fontFamily: fontFor(getLanguage()), fontSize, color, align: 'center', wordWrap: { width, useAdvancedWrap: true } });
/** The keys that go on: Space, and the left and right arrows (rule 11; Gloria's note named the left one). */
export const GO_ON = ['keydown-SPACE', 'keydown-LEFT', 'keydown-RIGHT'];
const BAND_BACK = { backgroundColor: 'rgba(0,0,0,0.6)', padding: { x: 24, y: 12 } }; // readable over the room when nothing is framed

/** The room's door tags on the page (room/cat.ts tagBox through the room camera); none outside a room. */
function tagBoxes(scene: Phaser.Scene): { x: number; y: number; w: number; h: number }[] {
  return (scene.children.list.filter((o) => o.name.startsWith('door-tag:') && (o as Phaser.GameObjects.Container).visible) as Phaser.GameObjects.Container[]).map((t) => {
    const b = tagBox(t), a = toPage(scene, { x: b.x, y: b.y }), z = toPage(scene, { x: b.x + b.w, y: b.y + b.h });
    return { x: a.x, y: a.y, w: z.x - a.x, h: z.y - a.y };
  });
}

/**
 * Review fix S14: a bubble beside its speaker's head that covers no door tag: the usual place (bubbleAt), else the other
 * side, else higher or lower by steps; when every place covers one, the usual place.
 */
function clearOfTags(scene: Phaser.Scene, head: { x: number; y: number }, w: number, h: number): { x: number; y: number } {
  const first = bubbleAt(head, w, h, MENU_BOX), tags = tagBoxes(scene), M = 6;
  const hits = (p: { x: number; y: number }) => tags.some((t) => p.x < t.x + t.w + M && t.x < p.x + w + M && p.y < t.y + t.h + M && t.y < p.y + h + M);
  if (!hits(first)) return first;
  const other = { x: Math.min(Math.max(head.x <= 960 ? head.x - 16 - w : head.x + 16, 24), 1920 - 24 - w), y: first.y };
  for (const dy of [0, -40, 40, -80, 80, -120, 120, -160, 160]) for (const p of [first, other]) {
    const c = { x: p.x, y: Math.min(Math.max(p.y + dy, MENU_BOX.bottom + 16), 1080 - 24 - h) };
    if (!hits(c)) return c;
  }
  return first;
}

/** Loads a picture on first use (loader.ts `need`). */
export async function load(scene: Phaser.Scene, file: string): Promise<void> {
  await need(scene, [file]);
}

/**
 * Plays `cues` over the scene. Resolves when the list ends, is skipped, `until` settles, or the scene shuts down. An empty
 * list resolves at once. `covered`: a card hides the room, so there is no shade (the card's own dim layer catches clicks),
 * the list draws over the card (an evidence card's depth 35; a document read from it stays on top), the cat talks from the bottom and speakers from the corners; a click on a `tap` object (the card, the dim layer) then means "next". The list
 * pauses while its scene is paused (an open panel). A free scene is `busy` while the list plays, so no hotspot, door,
 * person, Hint or clock event reacts under it. `passive`: the list takes no clicks and leaves the scene free, so a click
 * reaches the room below.
 */
export async function playCues(scene: Phaser.Scene, pub: PublicContent, cues: Cue[], opts: {
  replay?: boolean; exists?: (f: string) => boolean; voiceFile?: (id: string) => string; covered?: boolean; passive?: boolean; until?: Promise<unknown>; tap?: Phaser.GameObjects.GameObject[];
  /** The cat's steps for its bubble's step row, read each time a cat line is drawn (step 5.5). */
  steps?: () => BubbleOptions['steps'];
  /** Drawn right after the words of the list's last page (Poirot's "Clearer hint? Yes / No"). */
  tail?: () => Phaser.GameObjects.Container;
  /** A × on the bubble or subtitle that ends the list (Poirot's hint, review fix M5); a click outside it ends it too. */
  closeX?: boolean;
} = {}): Promise<void> {
  if (!cues.length) return;
  if (!opts.exists && !opts.voiceFile) warmCues(cues); // every voice of the list on its way while the first plays (speed plan, fix 3)
  const exists = opts.exists ?? has;
  const inRoom = scene.sys.settings.key === 'Room';
  // Decision 8: no stage-direction band and no brackets; a leftover stage direction plays as the cat's own line.
  cues = cutsceneWaits(cues.map((c) => (c.kind === 'action' ? { ...c, kind: 'cat', image: undefined } : c)), inRoom, opts.replay);
  // With Replay and Go on, the last line does not wait as well: the two buttons come as soon as it ends (review fix M5).
  if (opts.replay) cues = cues.map((c, i) => (i === cues.length - 1 && c.wait ? { ...c, wait: false } : c));
  const owner = scene as Phaser.Scene & { busy?: boolean };
  const took = 'busy' in owner && !owner.busy && !opts.passive; // a scene already busy (a card, a talk) gives it back itself
  if (took) owner.busy = true;
  const keys = scene.input.keyboard;
  const nameOf = (id = '') => t(pub.characters.find((c) => c.id === id)?.name ?? id);
  // Interactive: a click on it means "next", and the room below must not get the click. Covered: the card's layer does that.
  const shade = scene.add.rectangle(-1920, -1080, 3 * 1920, 3 * 1080, 0x000000, 0).setOrigin(0).setVisible(!opts.covered);
  if (!opts.covered && !opts.passive) shade.setInteractive({ useHandCursor: true });
  const pictureLayer = scene.add.container(0, 0);
  const frame = scene.add.rectangle(MID.x, MID.y, BOX.w, BOX.h).setStrokeStyle(4, hex(PALETTE.gold)).setVisible(false);
  const textLayer = scene.add.container(0, 0);
  // Hidden texts in the bubble's and the subtitle's style: they count a page's lines exactly as drawn.
  const meters = { bubble: scene.make.text({ style: bubbleStyle() }, false), subtitle: scene.make.text({ style: subtitleStyle() }, false) };
  // Skip sits in the bottom-right corner, beside the subtitle, never on it.
  const tips = scene.add.container(0, 0, [skipButton(scene, () => close())]); // hidden while a panel pauses the scene: it would show beside its sheet
  const root = scene.add.container(0, 0, [shade, pictureLayer, frame, textLayer, tips]).setDepth(opts.covered ? 36 : 30);

  let closed = false;
  let current: Cue | undefined; // the cue being shown
  let pictureUp: Cue | undefined; // the cue whose framed picture is up
  let place: ReturnType<typeof placeOf> = 'band';
  let shown = 0; // counts drawn pages, so a portrait that loads late redraws only its own page
  let anchor: { x: number; y: number } | undefined;
  let talking: string | undefined; // the speaker whose figure is in its talking pose
  let video: Phaser.GameObjects.Video | undefined;
  let light: Phaser.GameObjects.Container | undefined; // the 'glow' candle; one cue only
  let voiced: { cue: Cue; playing?: Playing } | undefined;
  let wake: (() => void) | undefined; // ends the current sleep or wait
  let timer: Phaser.Time.TimerEvent | undefined;
  const sounds: HTMLAudioElement[] = []; // cue sounds; a skip or shutdown stops them
  let onClose = () => {};
  const closing = new Promise<undefined>((resolve) => { onClose = () => resolve(undefined); });

  const next = () => wake?.();
  const close = () => {
    if (closed) return;
    closed = true;
    voiced?.playing?.stop();
    for (const s of sounds) s.pause();
    onClose();
    wake?.();
  };
  // Phaser pauses the scene's timers and tweens, not HTML audio or video: hold them while the scene is paused.
  let held: HTMLAudioElement[] = [];
  const scenePause = () => {
    tips.setVisible(false);
    voiced?.playing?.pause();
    void video?.pause();
    held = sounds.filter((a) => !a.paused && !a.ended);
    for (const a of held) a.pause();
  };
  const sceneResume = () => {
    tips.setVisible(true);
    voiced?.playing?.resume();
    void video?.resume();
    for (const a of held) void a.play().catch(() => undefined);
    held = [];
  };
  // Enter is Skip's key (its Return-key cap); a held Enter repeats keydown, which must not skip what comes next.
  const enter = (e: KeyboardEvent) => { if (!e.repeat) close(); };

  /** The cue's framed picture or clip replaces the one up. */
  const drawPicture = (cue: Cue) => {
    const seconds = holdSeconds(cue, voiced?.cue === cue ? voiced.playing?.seconds : undefined);
    pictureLayer.removeAll(true);
    video = light = undefined;
    pictureUp = cue;
    frame.setVisible(true);
    if (!cue.image || !exists(cue.image)) pictureLayer.add(drawPlaceholder(scene, BOX.x, BOX.y, placeholder(BOX.w, BOX.h, t(portraitName(pub, cue.image)))));
    else void load(scene, cue.image).then(() => {
      if (closed || pictureUp !== cue) return; // the list moved on while the picture loaded
      const img = scene.add.image(MID.x, MID.y, cue.image!);
      const fit = Math.min(BOX.w / img.width, BOX.h / img.height);
      pictureLayer.addAt(img.setScale(fit), 0); // under a clip that is already up
      // The push grows to the fitted size, never past it, so the picture stays inside the gold frame.
      if (cue.motion === 'push') scene.tweens.add({ targets: img.setScale(fit * 0.94), scale: fit, duration: seconds * 1000 });
      if (cue.motion === 'shake') scene.tweens.add({ targets: img, x: MID.x + 8, duration: 50, yoyo: true, repeat: 5 });
    });
    if (cue.clip && exists(cue.clip)) {
      const v = scene.add.video(MID.x, MID.y).loadURL(url(cue.clip), true);
      v.once(Phaser.GameObjects.Events.VIDEO_CREATED, () => v.setScale(Math.min(BOX.w / v.width, BOX.h / v.height)));
      const fail = () => { v.destroy(); if (video === v) video = undefined; }; // the still under it shows
      v.once(Phaser.GameObjects.Events.VIDEO_ERROR, fail).once(Phaser.GameObjects.Events.VIDEO_UNSUPPORTED, fail);
      pictureLayer.add(v.play());
      video = v;
    }
  };

  const drawGlow = (cue: Cue) => {
    light?.destroy();
    light = undefined;
    if (cue.motion !== 'glow') return;
    const seconds = holdSeconds(cue, voiced?.cue === cue ? voiced.playing?.seconds : undefined);
    const y = BOX.y + (BOX.h * 2) / 3;
    light = scene.add.container(BOX.x + 80, y, [
      scene.add.circle(0, 0, 70, hex(PALETTE.candle), 0.2), scene.add.circle(0, 0, 26, hex(PALETTE.candle), 0.7),
    ]);
    pictureLayer.add(light);
    scene.tweens.add({ targets: light, x: BOX.x + BOX.w - 80, duration: seconds * 1000 });
  };

  /** A bubble above and beside the speaker's head, or a subtitle with the speaker's name and portrait (the cat: its small face, no name). */
  const drawSpeech = (cue: Cue, piece: string, page: string | undefined, last: boolean, waits = false) => {
    const tail = last ? opts.tail?.() : undefined;
    const x = opts.closeX ? () => close() : undefined;
    if (place === 'bubble' && anchor) {
      const b = bubble(scene, 0, 0, piece, { page, tail, waits: waits && !tail, close: x, steps: cue.kind === 'cat' ? opts.steps?.() : undefined });
      const at = clearOfTags(scene, anchor, b.width, b.height);
      return textLayer.add(b.setPosition(at.x, at.y));
    }
    const speaker = cue.kind === 'speech' ? cue.speaker : undefined;
    const file = speaker ? portrait(speaker) : cue.kind === 'cat' ? faceFile('cat') : undefined;
    const ready = !!file && exists(file) && scene.textures.exists(file);
    textLayer.add(subtitle(scene, piece, { name: speaker && nameOf(speaker), portrait: file, page, tail, waits: waits && !tail, close: x }));
    if (file && exists(file) && !ready) {
      const mine = shown;
      void load(scene, file).then(() => { if (!closed && shown === mine) { textLayer.removeAll(true); drawSpeech(cue, piece, page, last, waits); } });
    }
  };

  const drawText = (cue: Cue, piece: string, page = 0, pages = 1, waits = false) => {
    textLayer.removeAll(true);
    shown++;
    // Spec, Speech: a long line split into pages shows "1 of 2 ▸" (the bubble and the subtitle draw the arrow).
    const count = pages > 1 ? t('{page} of {pages}').replace('{page}', String(page + 1)).replace('{pages}', String(pages)) : undefined;
    if (place !== 'band') return drawSpeech(cue, piece, count, cue === cues[cues.length - 1] && page === pages - 1, waits);
    const band = (color: string, text: string) => {
      const b = scene.add.text(960, 920, text, { ...caption(color), ...BAND_BACK }).setOrigin(0.5);
      if (waits) textLayer.add(continueMark(scene, b.x + b.width / 2 + px(20), b.y, px(6))); // just right of the band
      return b;
    };
    if (cue.kind === 'sound') textLayer.addAt(band(PALETTE.cream, `[${piece}]`), 0);
    else if (cue.kind === 'title') {
      textLayer.add(scene.add.text(MID.x, MID.y, piece, {
        fontFamily: TITLE_SERIF, fontSize: TEXT.title, color: PALETTE.gold, align: 'center', wordWrap: { width: BOX.w - 80, useAdvancedWrap: true }, ...BAND_BACK,
      }).setOrigin(0.5));
    } else {
      const label = scene.add.text(1860, 1000, piece, { fontFamily: fontFor(getLanguage()), fontSize: UI.text, color: PALETTE.wallDark, wordWrap: { width: 1200, useAdvancedWrap: true } }).setOrigin(1, 0.5);
      const plate = scene.add.rectangle(1880, 1000, label.width + 40, label.height + 24, hex(PALETTE.cream)).setOrigin(1, 0.5);
      textLayer.add([plate, label]);
    }
  };

  /** A new cue: its picture, where it is drawn, who is talking, and its sound. */
  const begin = (cue: Cue) => {
    current = cue;
    if (framed(cue, inRoom)) drawPicture(cue);
    drawGlow(cue);
    const covered = !!pictureUp || !!opts.covered;
    anchor = cue.kind === 'cat' ? catAt(scene) : cue.kind === 'speech' ? figureAt(scene, cue.speaker ?? '') : undefined;
    place = placeOf(cue, covered, anchor);
    shade.setFillStyle(0x000000, pictureUp ? 1 : 0);
    catTalk(scene, cue.kind === 'cat');
    if (talking) figureTalk(scene, talking, false);
    talking = cue.kind === 'speech' && anchor ? cue.speaker : undefined; // only a figure in the room has a talking pose
    if (talking) figureTalk(scene, talking, true);
    const s = sound(cue.sound);
    if (s) sounds.push(s);
  };

  const stage: Stage = {
    show(cue, piece, page, pages, waits) {
      if (closed) return;
      if (cue !== current) begin(cue);
      drawText(cue, piece, page, pages, waits);
    },
    pages(cue, text) {
      if (closed) return undefined;
      begin(cue); // where it goes decides the page size
      if (place === 'band') return undefined;
      const m = meters[place];
      return pages(text, MAX_LINES[place], (s) => m.getWrappedText(s).length);
    },
    async voice(cue) {
      const file = voicePath(cue, opts.voiceFile);
      const loading = file ? voice(file, exists) : undefined;
      void loading?.then((p) => { if (closed) p?.stop(); }); // loaded after a skip: never heard
      const playing = await Promise.race([loading, closing]); // a file that never loads must not hold the list
      if (closed) playing?.stop();
      else if (scene.sys.isPaused()) playing?.pause(); // loaded under an open panel
      voiced = { cue, playing };
      return playing;
    },
    sleep: (seconds) => new Promise<void>((resolve) => {
      const done = () => { timer?.remove(); timer = undefined; wake = undefined; resolve(); };
      if (closed) return resolve();
      wake = done;
      timer = scene.time.delayedCall(seconds * 1000, done);
    }),
    waitGo: () => new Promise<void>((resolve) => {
      if (closed) return resolve();
      wake = () => { wake = undefined; resolve(); };
    }),
    closed: () => closed,
  };

  shade.on('pointerup', next);
  opts.tap?.forEach((o) => o.on('pointerup', next));
  keys?.on('keydown-ENTER', enter);
  for (const k of GO_ON) keys?.on(k, next);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, close); // nothing hangs and nothing plays on
  scene.events.on(Phaser.Scenes.Events.PAUSE, scenePause);
  scene.events.on(Phaser.Scenes.Events.RESUME, sceneResume);
  void opts.until?.then(close, close);

  for (;;) {
    current = pictureUp = undefined;
    // Speech advance: Manual holds every cue list, not only some: the old behaviour, on purpose.
    if ((await runCues(cues, stage, captionText, { waitForMe: getWaitForMe() })) === 'closed' || !opts.replay) break;
    // The last line stays up, raised a little, with Replay and Go on under it at once (review fix M5).
    for (const o of textLayer.list as (Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject)[]) if (place === 'band') o.y -= px(70);
    const again = await new Promise<boolean>((resolve) => {
      wake = () => { wake = undefined; resolve(false); }; // a click on the shade, an arrow key or Skip also goes on
      const y = place === 'band' ? 960 : 600;
      textLayer.add([button(scene, 760, y, t('Replay'), () => resolve(true)), button(scene, 1160, y, t('Go on'), () => resolve(false), { kind: 'primary' })]);
    });
    textLayer.removeAll(true);
    if (!again || closed) break;
    pictureLayer.removeAll(true);
    frame.setVisible(false);
    shade.setFillStyle(0x000000, 0);
    video = light = undefined;
  }

  voiced?.playing?.stop();
  catTalk(scene, false);
  if (talking) figureTalk(scene, talking, false);
  keys?.off('keydown-ENTER', enter);
  for (const k of GO_ON) keys?.off(k, next);
  opts.tap?.forEach((o) => o.off('pointerup', next));
  scene.events.off(Phaser.Scenes.Events.SHUTDOWN, close);
  scene.events.off(Phaser.Scenes.Events.PAUSE, scenePause);
  scene.events.off(Phaser.Scenes.Events.RESUME, sceneResume);
  root.destroy();
  meters.bubble.destroy();
  meters.subtitle.destroy();
  if (took) owner.busy = false;
}
