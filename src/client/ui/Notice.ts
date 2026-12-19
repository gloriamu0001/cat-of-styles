// The notice card (stage 8, decision 11; docs/plan/stage-8-sources/notice-and-act-mockup.md): top centre under the menu
// line, bottle green with a 1 px gilt line, a small gilt icon and one line of ivory text, the chime once. One queue, one
// card at a time, the calling event first, then the act screen's, then rooms. A card fades after 4 s or on a click on
// it. It never blocks play: the card itself is the only thing that takes a click, and no scene turns busy for it.
import * as Phaser from 'phaser';
import { fontFor, getLanguage } from '../i18n.ts';
import { centredIn } from '../room/camera.ts';
import { sound } from '../scenes/Event.ts';
import { box, icon, paint } from './paint.ts';
import { K, PALETTE, px, UI } from './styles.ts';

/** The order the queue keeps: a calling event, then an act screen's notice, then a room. */
export type NoticePriority = 'call' | 'act' | 'room';
export const NOTICE_ICONS = {
  /** A speaker: something heard (a creak, voices). */
  sound: 'M4 9v6h4l5 4V5L8 9H4zM16 9c1.3 1.6 1.3 4.4 0 6M18.5 6.5c2.8 3 2.8 8 0 11',
  /** A key: a room unlocked. */
  key: 'M4 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0M11 12h9M17 12v3M20 12v2.5',
  /** A clock: Poirot is busy. */
  clock: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 7v5l3 2',
  /** An open book: a new find went into the notebook (review fix M4). */
  book: 'M3 6c3-1.5 6-1.5 9 0v13c-3-1.5-6-1.5-9 0zM12 6c3-1.5 6-1.5 9 0v13c-3-1.5-6-1.5-9 0z',
};
export type NoticeIcon = keyof typeof NOTICE_ICONS;
/**
 * `ms`: how long it stays (default NOTICE_MS). `passive`: it takes no click, so a click on it reaches the room below
 * (the new-find notice, review fix M4).
 */
export interface NoticeOptions { icon?: NoticeIcon; priority?: NoticePriority; ms?: number; passive?: boolean }
export interface Notice { text: string; icon: NoticeIcon; priority: NoticePriority; ms?: number; passive?: boolean }

/** How long a card stays, and its fades, in ms. A new find's notice is shorter (FIND_MS). */
export const NOTICE_MS = 4000, FADE_IN_MS = 200, FADE_OUT_MS = 400, FIND_MS = 2000;
export const NOTICE_SOUND = 'sounds/notice.mp3';
const RANK: Record<NoticePriority, number> = { call: 0, act: 1, room: 2 };

/** A drawn card: `clicked` settles on a click on it, `fade` takes it away. */
export interface ShownCard { clicked: Promise<unknown>; fade: () => Promise<void> }

/**
 * The queue, apart from drawing so it can be tested: `show` draws one card. A card waits for the one on screen (no card
 * is cut short), and the next to show is the highest priority, in order of arrival within a priority.
 */
export function noticeQueue(show: (n: Notice) => ShownCard, wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))) {
  const items: Notice[] = [];
  let running = false;
  const run = async () => {
    running = true;
    while (items.length) {
      const n = items.shift()!;
      const card = show(n);
      await Promise.race([wait(n.ms ?? NOTICE_MS), card.clicked]);
      await card.fade();
    }
    running = false;
  };
  return {
    push(n: Notice) {
      const at = items.findIndex((x) => RANK[x.priority] > RANK[n.priority]);
      if (at < 0) items.push(n); else items.splice(at, 0, n);
      if (!running) void run();
    },
    waiting: () => items.length,
    busy: () => running,
  };
}

const PHONE = K > 1;
/** Where the card's top sits: under the menu line (the menu pill ends at px(68)); on a phone in the plaque's and the menu's line, above every door tag. */
export const NOTICE_TOP = PHONE ? px(10) : px(84);

/** The scene a card goes in: the menu's (Hud) while it is up, so the room's camera never moves it; else `scene`. */
const target = (scene: Phaser.Scene): Phaser.Scene => {
  const hud = scene.scene.get('Hud');
  return hud?.sys.isActive() ? hud : scene;
};

/** Draws one card in `scene`, top centre, and plays the chime. */
export function drawNotice(scene: Phaser.Scene, n: Notice): ShownCard {
  const font = fontFor(getLanguage());
  const fontSize = PHONE ? UI.text : px(17), ic = PHONE ? Math.round(UI.text * 1.25) : px(22);
  const pad = { t: px(10), r: px(18), b: px(10), l: px(12) }, gap = px(12), maxW = Math.floor(1920 * (PHONE ? 0.5 : 0.86)); // phone: wraps before it reaches the room plaque (round 9 act 4 notice)
  const label = scene.add.text(0, 0, n.text, {
    fontFamily: font, fontSize, color: PALETTE.ivory, lineSpacing: px(3), wordWrap: { width: maxW - pad.l - ic - gap - pad.r, useAdvancedWrap: true },
  });
  // Two or more lines: narrow the wrap while the line count holds, so the lines come out even (no word alone at the end).
  const lines = () => label.getWrappedText().length, n0 = lines();
  for (let ww = label.style.wordWrapWidth ?? 0; n0 > 1 && ww > 100; ww -= 8) {
    label.setWordWrapWidth(ww - 8, true);
    if (lines() > n0) { label.setWordWrapWidth(ww, true); break; }
  }
  const w = Math.ceil(pad.l + ic + gap + label.width + pad.r), h = Math.ceil(Math.max(ic, label.height) + pad.t + pad.b);
  const m = 24; // the shadow's margin
  const key = paint(scene, `ui:notice:${n.icon}:${w}x${h}`, w + 2 * m, h + 2 * m, (c) => {
    c.save();
    c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 18; c.shadowOffsetY = 6;
    c.fillStyle = 'rgba(31,59,45,.92)';
    box(c, m, m, w, h, 4).fill();
    c.restore();
    c.lineWidth = 1; c.strokeStyle = PALETTE.gilt;
    box(c, m + 0.5, m + 0.5, w - 1, h - 1, 4).stroke();
    icon(c, NOTICE_ICONS[n.icon], m + pad.l, m + (h - ic) / 2, ic, PALETTE.gilt, 1.6);
  });
  const plate = scene.add.image(-m, -m, key).setOrigin(0);
  label.setPosition(pad.l + ic + gap, (h - label.height) / 2);
  const card = scene.add.container(960 - w / 2 + centredIn(scene).x, NOTICE_TOP, [plate, label]).setDepth(1000).setAlpha(0).setSize(w, h);
  if (!n.passive) { // a passive card lets every click through to the room
    card.setInteractive(new Phaser.Geom.Rectangle(w / 2, h / 2, w, h), Phaser.Geom.Rectangle.Contains);
    if (card.input) card.input.cursor = 'pointer';
  }
  sound(NOTICE_SOUND);
  let gone = () => {};
  const over = new Promise<void>((r) => { gone = r; });
  const end = () => { if (card.active) card.destroy(); gone(); };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, end); // a scene that goes away must not hang the queue
  const clicked = new Promise<void>((r) => { card.once('pointerup', () => r()); void over.then(() => r()); });
  scene.tweens.add({ targets: card, alpha: 1, duration: FADE_IN_MS });
  return {
    clicked,
    fade: () => {
      if (!card.active) return Promise.resolve();
      if (card.input) card.disableInteractive();
      scene.tweens.killTweensOf(card);
      scene.tweens.add({ targets: card, alpha: 0, duration: FADE_OUT_MS, onComplete: () => { scene.events.off(Phaser.Scenes.Events.SHUTDOWN, end); end(); } });
      return over;
    },
  };
}

/** Each card is drawn in the scene it was asked for (or the menu's) when its turn comes. */
const queue = noticeQueue((n) => drawNotice(target((n as Notice & { scene: Phaser.Scene }).scene), n));

/**
 * Shows `text` (already in the player's language) on a notice card, after any card before it of the same or a higher
 * priority. Default icon: the speaker; default priority: 'room'.
 */
export function notify(scene: Phaser.Scene, text: string, opts: NoticeOptions = {}): void {
  queue.push({ text, icon: opts.icon ?? 'sound', priority: opts.priority ?? 'room', ms: opts.ms, passive: opts.passive, scene } as Notice);
}
