// The menu (spec: Menu, folded and open; boards Menu, Main, Style). Folded: a green pill top right with the three-line
// icon and the word Menu (a phone: the icon alone, smaller), an oxblood dot when a find is new, a soft gilt glow when Hint glows. Open: a green strip of items, each an icon and a word;
// a greyed item does nothing. A click outside or Esc folds it. While a window is open the strip stays open with that
// window's item lit. On a phone the open menu is a column at the right edge, and it goes away while a window is open:
// the window fills 94 % of the page, so the column or the pill would cover its right side and its ×.
import * as Phaser from 'phaser';
import { fontFor, getLanguage, t } from '../i18n.ts';
import { focusable } from './focus.ts';
import { box, icon, insetLine, paint } from './paint.ts';
import { hex, K, PALETTE, px, reducedMotion, UI } from './styles.ts';
import { windowsOpen } from './Window.ts';

/** The boards' 24 by 24 line icons. */
export const MENU_ICONS = {
  menu: 'M4 7h16M4 12h16M4 17h16',
  notebook: 'M4 5h6a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zM20 5h-6a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h6z',
  map: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  suspects: 'M6 8a3 3 0 1 0 6 0a3 3 0 1 0-6 0M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M14.5 9a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M15.5 14.2c3 .2 5.5 2.6 5.5 5.8',
  hint: 'M4 5h16v11H9l-5 4zM10 9a2 2 0 1 1 3 1.7c-.6.4-1 .8-1 1.5M12 14v.4',
  solve: 'M4 10a6 6 0 1 0 12 0a6 6 0 1 0-12 0M14.5 14.5L20 20',
  settings: 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1',
  fold: 'M9 6l6 6-6 6',
};

export interface MenuItem { id: string; label: string; icon: string }
export interface MenuOptions {
  items: MenuItem[];
  /** Whether an item works now; polled every frame. A greyed item ignores clicks. */
  enabled: (id: string) => boolean;
  /** The item whose window is open, if any: the strip stays open with it lit. */
  active?: () => string | undefined;
  /** The dot on the folded pill (a new find not yet seen). */
  badge?: () => boolean;
  /** Items that glow, steady and soft (the Hint after 3 minutes with no new find); the folded pill glows with them. No dot, no pulse. */
  glow?: (id: string) => boolean;
  /** Items whose icon nudges now (someone is speaking elsewhere: the Map); the folded pill's icon nudges with them. */
  nudge?: (id: string) => boolean;
  onPick: (id: string) => void;
}
export interface Menu {
  container: Phaser.GameObjects.Container;
  open: () => void;
  fold: () => void;
  isOpen: () => boolean;
}

const TEXT = '#e3d6b8', LIT = '#f6e7b8';
/** Where the menu sits: its right edge and the middle of its height (the boards' nav, 12 px in and 10 px down, 64 tall). */
export const MENU_AT = { right: 1920 - px(12), cy: px(42) };
/** The folded pill, in the canvas's top-right corner: its width (set when the menu is built), its margin and its bottom. */
export const PILL = { w: px(150), right: px(16), bottom: px(42) + px(52) / 2 };

/** A green plate with the boards' double gilt line and drop shadow, as a texture of w by h plus its shadow margin. */
function plate(scene: Phaser.Scene, w: number, h: number): Phaser.GameObjects.Image {
  const m = 14;
  const key = paint(scene, `ui:menuplate:${w}x${h}`, w + 2 * m, h + 2 * m, (c) => {
    c.save();
    c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 16; c.shadowOffsetY = 4;
    c.fillStyle = PALETTE.green;
    box(c, m, m, w, h, 4).fill();
    c.restore();
    insetLine(c, m, m, w, h, 0, 1.5, PALETTE.gilt, 4);
    insetLine(c, m, m, w, h, px(4), 1.5, 'rgba(184,146,74,.55)', 4);
  });
  return scene.add.image(-m, -m, key).setOrigin(0);
}

/** A soft gilt glow round a w by h box, steady (no pulse), drawn behind it. */
function glowImage(scene: Phaser.Scene, w: number, h: number): Phaser.GameObjects.Image {
  const m = 18;
  const key = paint(scene, `ui:menuglow:${w}x${h}`, w + 2 * m, h + 2 * m, (c) => {
    c.shadowColor = 'rgba(217,182,106,.95)'; c.shadowBlur = 16;
    c.fillStyle = 'rgba(217,182,106,.55)';
    box(c, m + 2, m + 2, w - 4, h - 4, 6).fill();
  });
  return scene.add.image(-m, -m, key).setOrigin(0).setVisible(false);
}

/** A white icon texture, tinted by the caller. */
const iconImage = (scene: Phaser.Scene, name: string, d: string, size: number, stroke: number) =>
  scene.add.image(0, 0, paint(scene, `ui:icon:${name}:${size}`, size, size, (c) => icon(c, d, 0, 0, size, '#ffffff', stroke))).setOrigin(0, 0.5);

/** The menu, top right of `scene`. It updates itself every frame. */
export function menu(scene: Phaser.Scene, opts: MenuOptions): Menu {
  const font = fontFor(getLanguage());
  let userOpen = false;
  const root = scene.add.container(0, 0);

  // A click outside the open strip folds it (and goes no further).
  const outside = scene.add.zone(-1920, 0, 2 * 1920, 2 * 1080).setOrigin(0).setInteractive().setVisible(false); // the whole canvas: the menu's page sits in its top-right corner
  outside.on('pointerup', () => { userOpen = false; });
  root.add(outside);

  // Folded: the pill. A phone shows the three-line icon alone, on a smaller square (rule 4); its touch zone stays UI.touch.
  const phone = K > 1;
  const ph = phone ? px(36) : px(52), pIcon = phone ? px(20) : px(24);
  const pLabel = scene.add.text(0, 0, phone ? '' : t('Menu'), { fontFamily: font, fontSize: px(17), color: PALETTE.paper }).setOrigin(0, 0.5);
  const pw = phone ? ph : Math.ceil(px(16) + pIcon + px(10) + pLabel.width + px(20));
  const px0 = 1920 - PILL.right - pw, py0 = MENU_AT.cy - ph / 2;
  PILL.w = pw;
  PILL.bottom = MENU_AT.cy + ph / 2;
  const pill = scene.add.container(px0, py0);
  const pIco = iconImage(scene, 'menu', MENU_ICONS.menu, pIcon, 2).setOrigin(0.5).setPosition((phone ? (ph - pIcon) / 2 : px(16)) + pIcon / 2, ph / 2).setTint(hex(PALETTE.paper));
  pLabel.setPosition(px(16) + pIcon + px(10), ph / 2);
  const pRing = scene.add.graphics().lineStyle(3, hex(PALETTE.giltLight)).strokeRoundedRect(-4, -4, pw + 8, ph + 8, 6).setVisible(false);
  const r = px(13) / 2;
  const badge = scene.add.circle(pw + px(5) - r, -px(5) + r, r, hex(PALETTE.oxblood)).setStrokeStyle(3, hex(PALETTE.paper)).setVisible(false);
  const pHit = scene.add.zone((pw - Math.max(pw, UI.touch)) / 2, (ph - Math.max(ph, UI.touch)) / 2, Math.max(pw, UI.touch), Math.max(ph, UI.touch)).setOrigin(0).setInteractive({ useHandCursor: true });
  const pHalo = glowImage(scene, pw, ph);
  pill.add([pHalo, pRing, plate(scene, pw, ph), pIco, pLabel, badge, pHit]);
  let pOver = false, pFocus = false;
  const pShow = () => pRing.setVisible(pOver || pFocus);
  const openIt = () => { userOpen = true; };
  pHit.on('pointerover', () => { pOver = true; pShow(); }).on('pointerout', () => { pOver = false; pShow(); }).on('pointerup', openIt);
  if (!reducedMotion()) scene.tweens.add({ targets: badge, scale: { from: 1, to: 1.25 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.InOut' });

  // Open: the strip, laid out right to left from the menu's right edge.
  const column = K > 1;
  const ih = column ? UI.touch : px(46), hh = Math.max(ih, UI.touch), iIcon = px(21), pad = px(11), gap = px(8);
  const strip = scene.add.container(0, 0);
  type Row = { id: string; parts: Phaser.GameObjects.Container; label: Phaser.GameObjects.Text; ico: Phaser.GameObjects.Image; line: Phaser.GameObjects.Rectangle; halo: Phaser.GameObjects.Image; ring: Phaser.GameObjects.Graphics; over: boolean; focus: boolean };
  const rows: Row[] = [];
  let x = px(4);
  const cells: Phaser.GameObjects.Container[] = [], widths: number[] = [];
  for (const it of opts.items) {
    const label = scene.add.text(pad + iIcon + gap, ih / 2, it.label, { fontFamily: font, fontSize: px(16), color: TEXT }).setOrigin(0, 0.5);
    const w = Math.ceil(pad + iIcon + gap + label.width + pad);
    const ico = iconImage(scene, it.id, it.icon, iIcon, 1.6).setOrigin(0.5).setPosition(pad + iIcon / 2, ih / 2).setTint(hex(TEXT)); // centred: it can wobble
    const line = scene.add.rectangle(label.x, ih / 2 + label.height / 2 + 1, label.width, 3, hex(PALETTE.giltLight)).setOrigin(0).setVisible(false);
    const halo = glowImage(scene, w, ih);
    const ring = scene.add.graphics().lineStyle(3, hex(PALETTE.giltLight)).strokeRoundedRect(px(4), px(4), w - 2 * px(4), ih - 2 * px(4), 5).setVisible(false);
    const hit = scene.add.zone(0, (ih - hh) / 2, w, hh).setOrigin(0).setInteractive({ useHandCursor: true });
    const parts = scene.add.container(x, 0, [halo, ring, ico, label, line, hit]);
    const row: Row = { id: it.id, parts, label, ico, line, halo, ring, over: false, focus: false };
    const pick = () => { if (opts.enabled(it.id)) { userOpen = false; opts.onPick(it.id); } };
    hit.on('pointerover', () => { row.over = true; }).on('pointerout', () => { row.over = false; }).on('pointerup', pick);
    parts.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: parts, ring: (f) => { row.focus = f; }, act: pick, can: () => opts.enabled(it.id) }, true));
    rows.push(row);
    cells.push(parts);
    widths.push(w);
    x += w;
  }
  // The fold arrow at the end.
  const fIcon = px(18), fw = px(4) + fIcon + px(10);
  const fold = () => { const a = opts.active?.(); if (a) opts.onPick(a); else userOpen = false; }; // with a window open, it closes the window
  const fIco = iconImage(scene, 'fold', MENU_ICONS.fold, fIcon, 1.8).setPosition(px(4), ih / 2).setTint(hex(PALETTE.gilt));
  const fRing = scene.add.graphics().lineStyle(3, hex(PALETTE.giltLight)).strokeRoundedRect(0, px(4), fw - px(4), ih - 2 * px(4), 5).setVisible(false);
  const fHit = scene.add.zone(0, (ih - hh) / 2, Math.max(fw, UI.touch), hh).setOrigin(0).setInteractive({ useHandCursor: true }).on('pointerup', fold);
  const fCell = scene.add.container(x, 0, [fRing, fIco, fHit]);
  fCell.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: fCell, ring: (f) => fRing.setVisible(f), act: fold }, true));
  x += fw;
  let sw = x + px(4), sh = ih;
  if (column) { // a phone (spec: Phone landscape): one item per row down the right edge, the fold arrow last
    cells.forEach((cell, i) => cell.setPosition(px(4), i * ih));
    fCell.setPosition(px(4), cells.length * ih);
    sw = Math.max(...widths, fw) + 2 * px(4);
    sh = (cells.length + 1) * ih;
  }
  strip.add([plate(scene, sw, sh), ...cells, fCell]);
  strip.setPosition(MENU_AT.right - sw, MENU_AT.cy - ih / 2);
  pill.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: pill, ring: (f) => { pFocus = f; pShow(); }, act: openIt }, true));

  root.add([pill, strip]);
  const esc = () => { userOpen = false; };
  scene.input.keyboard?.on('keydown-ESC', esc);

  // The nudge (stage 5b, board 20): a short wobble of the icon every 2 s, none with reduced motion.
  const wobble = (on: boolean) => {
    if (!on || reducedMotion()) return 0;
    const f = (scene.time.now % 2000) / 400;
    return f < 1 ? Math.sin(f * Math.PI * 3) * 14 * (1 - f) : 0;
  };
  const refresh = () => {
    const active = opts.active?.();
    const nudged = rows.filter((row) => !!opts.nudge?.(row.id));
    pIco.setAngle(wobble(nudged.length > 0));
    for (const row of rows) row.ico.setAngle(wobble(nudged.includes(row)));
    const isOpen = userOpen || !!active, away = column && (!!active || windowsOpen() > 0);
    pill.setVisible(!isOpen && !away);
    strip.setVisible(isOpen && !away);
    outside.setVisible(userOpen && !active);
    if (userOpen && !active) outside.setInteractive(); else outside.disableInteractive();
    badge.setVisible(!!opts.badge?.());
    pHalo.setVisible(rows.some((row) => !!opts.glow?.(row.id)));
    for (const row of rows) {
      const on = opts.enabled(row.id), lit = row.id === active, glows = !!opts.glow?.(row.id);
      const color = hex(lit || glows || (on && row.over) ? LIT : TEXT);
      row.parts.setAlpha(on || lit ? 1 : 0.45);
      row.label.setColor(lit || glows || (on && row.over) ? LIT : TEXT);
      row.ico.setTint(color);
      row.line.setVisible(lit);
      row.halo.setVisible(glows);
      row.ring.setVisible(row.focus);
    }
  };
  refresh();
  scene.events.on(Phaser.Scenes.Events.UPDATE, refresh);
  root.once(Phaser.GameObjects.Events.DESTROY, () => {
    scene.events.off(Phaser.Scenes.Events.UPDATE, refresh);
    scene.input.keyboard?.off('keydown-ESC', esc);
  });
  return { container: root, open: openIt, fold: () => { userOpen = false; }, isOpen: () => userOpen || !!opts.active?.() };
}
