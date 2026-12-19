// Door tags (spec: Door tag; stage 5c, A3): the room plaque's style, a plain brown rectangle at about 60% opacity with the
// plaque's double gilt rule and no arched top, a small door icon on the left and the room's name beside it in one or two
// rows (the area's short `tag` name), as wide as its text. A bolted door is dimmed and shows a lock. A gilt ring on hover and keyboard focus.
import * as Phaser from 'phaser';
import { fontFor, getLanguage, tagRows } from '../i18n.ts';
import { focusable } from './focus.ts';
import { box, icon, insetLine, paint } from './paint.ts';
import { hex, PALETTE, px, UI } from './styles.ts';

const DOOR = 'M5 21V5a2 2 0 0 1 2-2h7v18M14 21h5M14 3l5 2v16M11 12h.5';
const LOCK = 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3';
/** The brown of the change list (A3). */
const FILL = 'rgba(74,36,25,.62)';

/**
 * A door tag centred on (x, y): one row if it fits `maxW`, else two rows at the break that makes it narrowest (a single
 * long word can make it wider: the caller lets it reach past its door then). `locked` shows the lock and dims it; a
 * click still calls `onClick` (the cat says why).
 */
export function doorTag(scene: Phaser.Scene, x: number, y: number, label: string, onClick: () => void, opts: { locked?: boolean; maxW?: number } = {}): Phaser.GameObjects.Container {
  const lang = getLanguage(), ic = px(13), padX = px(7), padY = px(5), gap = px(4);
  const text = scene.add.text(0, 0, label, { fontFamily: fontFor(lang), fontSize: UI.label, color: PALETTE.paper, align: 'left', lineSpacing: 0 }).setOrigin(0, 0.5);
  text.setText(tagRows(label, (s) => text.setText(s).width, Math.max(1, (opts.maxW ?? 4000) - 2 * padX - ic - gap)));
  const w = Math.ceil(2 * padX + ic + gap + text.width), h = Math.ceil(2 * padY + Math.max(text.height, ic)), m = 10;
  const skin = (locked?: boolean) => paint(scene, `ui:door:${w}x${h}:${locked ? 'lock' : 'open'}`, w + 2 * m, h + 2 * m, (c) => {
    c.save();
    c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 8; c.shadowOffsetY = 2;
    c.fillStyle = FILL;
    box(c, m, m, w, h, 3).fill();
    c.restore();
    insetLine(c, m, m, w, h, 0, 2, PALETTE.gilt, 3); // the plaque's double rule (ui/Plaque.ts), a little finer
    insetLine(c, m, m, w, h, px(3), 1, 'rgba(184,146,74,.6)', 2);
    icon(c, locked ? LOCK : DOOR, m + padX, m + (h - ic) / 2, ic, PALETTE.paper, 1.7);
  });
  const bg = scene.add.image(0, 0, skin(opts.locked));
  text.setPosition(-w / 2 + padX + ic + gap, 0);
  const ring = scene.add.graphics().lineStyle(3, hex(PALETTE.paper)).strokeRoundedRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 6).setVisible(false);
  const hit = scene.add.zone(0, 0, Math.max(w, UI.touch), Math.max(h, UI.touch)).setInteractive({ useHandCursor: true });
  const c = scene.add.container(x, y, [ring, bg, text, hit]).setSize(w, h).setAlpha(opts.locked ? 0.75 : 1);
  let over = false, focused = false;
  const show = () => ring.setVisible(over || focused);
  hit.on('pointerover', () => { over = true; show(); }).on('pointerout', () => { over = false; show(); }).on('pointerup', onClick);
  // A room that opens mid-talk (JC1) loses its lock at once (room/cat.ts unlockTags); the click is the open door's after the next redraw.
  if (opts.locked) c.setData('unlock', () => { bg.setTexture(skin(false)); c.setAlpha(1); });
  c.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: c, ring: (f) => { focused = f; show(); }, act: onClick }));
  return c;
}
