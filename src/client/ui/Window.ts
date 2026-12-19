// The window (spec: Shared components; board Case): the one overlay for everything that is not room art. 4/5 of the page
// (94 % on a phone), ivory paper in a mahogany frame with a gilt line, the title top left, the close button on the frame's
// corner. Opens with a 160 ms fade and rise (a plain fade with reduced motion); ×, a click on the scrim or Esc closes it.
import * as Phaser from 'phaser';
import { fontFor, getLanguage } from '../i18n.ts';
import type { Box } from '../rooms.ts';
import { closeButton } from './CloseButton.ts';
import { pushFocus } from './focus.ts';
import { box, insetLine, paint } from './paint.ts';
import { scrim } from './Scrim.ts';
import { K, PALETTE, px, reducedMotion, SHADOW, TITLE_SERIF, UI } from './styles.ts';

/** The window's outer box at 1920 by 1080 (1152 by 648 at 144, 100 on the boards); a phone gets 94 % of the page. */
export const WINDOW: Box = K > 1 ? { x: 58, y: 32, w: 1804, h: 1016 } : { x: 192, y: 133, w: 1536, h: 864 };

export interface WindowOptions {
  title?: string;
  /** Called once, after the window has gone (by ×, scrim, Esc, close() or the scene shutting down). */
  onClose?: () => void;
  /** Default 30: over the room, its people and the cat's bubble. */
  depth?: number;
  /** Another size, still centred (an evidence card over the notebook is smaller). */
  w?: number;
  h?: number;
  /** On a phone, the window's height in CSS px instead (stage 5c rule 7: centred, 18 to 30 px clear above and below). */
  phoneH?: number;
  /** The window's top in page px, instead of centred (the phone Verdict goes up to make room for its button). */
  y?: number;
  /** False keeps the window open on ×, a scrim click or Esc (something inside it is still playing). */
  canClose?: () => boolean;
}
export interface GameWindow {
  /** Holds the frame, the paper and the title: add content here, in page coordinates, and it fades and rises with them. */
  root: Phaser.GameObjects.Container;
  /** The paper inside the frame, in page coordinates. */
  paper: Box;
  /** The title, when the window has one. */
  title?: Phaser.GameObjects.Text;
  close: () => void;
}

/** Game px per CSS px on a phone turned to landscape (as minFor in styles.ts); 1 elsewhere. */
const PER_CSS = K > 1 && typeof window !== 'undefined'
  ? 1920 / Math.min(Math.max(innerWidth, innerHeight), (Math.min(innerWidth, innerHeight) * 16) / 9) : 1;
/** A phone height in CSS px as game px. */
export const phoneHeight = (css: number): number => Math.round(css * PER_CSS);

let shown = 0;
/** How many windows are open now, in any scene (a phone's menu goes away meanwhile: it would sit on the ×). */
export const windowsOpen = (): number => shown;

/** Opens a window over `scene`. */
export function openWindow(scene: Phaser.Scene, opts: WindowOptions = {}): GameWindow {
  const w = opts.w ?? WINDOW.w, h = K > 1 && opts.phoneH ? phoneHeight(opts.phoneH) : opts.h ?? WINDOW.h, x = Math.round((1920 - w) / 2), y = opts.y ?? Math.round((1080 - h) / 2);
  const depth = opts.depth ?? 30, F = px(10), m = SHADOW.blur * 2; // m: room for the shadow round the frame
  const key = paint(scene, `ui:window:${w}x${h}`, w + 2 * m, h + 2 * m, (c) => {
    c.save();
    c.shadowColor = SHADOW.color; c.shadowBlur = SHADOW.blur; c.shadowOffsetY = SHADOW.y;
    c.fillStyle = PALETTE.mahogany;
    box(c, m, m, w, h, 4).fill();
    c.restore();
    insetLine(c, m, m, w, h, 0, 1, '#2a140d', 4);
    insetLine(c, m, m, w, h, px(4), 1.5, 'rgba(184,146,74,.45)', 4);
    c.fillStyle = PALETTE.ivory;
    c.fillRect(m + F, m + F, w - 2 * F, h - 2 * F);
    insetLine(c, m + F, m + F, w - 2 * F, h - 2 * F, 0, 2, PALETTE.gilt);
    insetLine(c, m + F, m + F, w - 2 * F, h - 2 * F, px(6), 1.5, 'rgba(184,146,74,.5)');
  });
  const paper: Box = { x: x + F, y: y + F, w: w - 2 * F, h: h - 2 * F };

  let open = true;
  shown++;
  const popFocus = pushFocus();
  const close = () => {
    if (!open) return;
    open = false;
    shown--;
    scene.input.keyboard?.off('keydown-ESC', ask);
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, close);
    popFocus();
    dim.destroy();
    root.destroy();
    opts.onClose?.();
  };
  const ask = () => { if (opts.canClose?.() !== false) close(); }; // ×, the scrim and Esc
  const dim = scrim(scene, ask).setDepth(depth);
  const frame = scene.add.image(x - m, y - m, key).setOrigin(0);
  const keep = scene.add.zone(x, y, w, h).setOrigin(0).setInteractive(); // a click on the window is not a click on the scrim
  const root = scene.add.container(0, 0, [keep, frame]).setDepth(depth);
  const title = opts.title === undefined ? undefined : scene.add.text(paper.x + px(30), paper.y + px(18), opts.title, {
    fontFamily: TITLE_SERIF, fontSize: px(32), color: PALETTE.ink, wordWrap: { width: paper.w - 2 * px(30) - px(44), useAdvancedWrap: true },
  });
  if (title) root.add(title);
  const r = Math.max(px(44), UI.touch) / 2 + 6; // the button's radius and its focus ring: kept on the page (a phone's window nearly fills it)
  root.add(closeButton(scene, Math.min(x + w - 2, 1920 - r), Math.max(y + 2, r), ask));
  scene.input.keyboard?.on('keydown-ESC', ask);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, close);

  // Opens with a 160 ms fade and an 8 board px rise; with reduced motion, only the fade.
  for (const o of [dim, root]) o.setAlpha(0);
  scene.tweens.add({ targets: [dim, root], alpha: 1, duration: 160 });
  if (!reducedMotion()) {
    root.setY(px(8));
    scene.tweens.add({ targets: root, y: 0, duration: 160, ease: 'Quad.Out' });
  }
  return { root, paper, title, close };
}
