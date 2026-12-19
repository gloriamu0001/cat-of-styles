// Small drawn icons and the Skip button of the speech standard (stage 5b, rule 10; stage 5c, rules 1 and 2): Skip always
// sits bottom right, plain text; with a keyboard a Return-key cap follows it (Enter skips too), on a touch screen a skip icon.
import * as Phaser from 'phaser';
import { fontFor, getLanguage, t } from '../i18n.ts';
import { isTouch } from '../platform.ts';
import { focusable } from './focus.ts';
import { hex, K, PALETTE, px, UI } from './styles.ts';

const QUIET = 'rgba(239,227,198,.85)';

/** A skip icon (two triangles and a bar) `s` tall, its left edge at x and centred on y. Returns its width. */
export function skipIcon(g: Phaser.GameObjects.Graphics, x: number, y: number, s: number, color: number): number {
  const w = s * 0.5, top = y - s / 2, bottom = y + s / 2;
  g.fillStyle(color).fillTriangle(x, top, x, bottom, x + w, y).fillTriangle(x + w, top, x + w, bottom, x + 2 * w, y)
    .fillRect(x + 2 * w, top, Math.max(2, s * 0.14), s);
  return 2 * w + Math.max(2, s * 0.14);
}

/** A Return key: a cap `s` tall with the ↵ arrow, its left edge at x and centred on y. Returns its width. */
export function returnKey(g: Phaser.GameObjects.Graphics, x: number, y: number, s: number, color: number): number {
  const w = s * 1.3, line = Math.max(1.5, s * 0.08);
  g.lineStyle(line, color, 0.9).strokeRoundedRect(x, y - s / 2, w, s, s * 0.18);
  const r = x + w * 0.72, l = x + w * 0.3, top = y - s * 0.24, mid = y + s * 0.12, a = s * 0.14;
  g.lineStyle(line, color).beginPath().moveTo(r, top).lineTo(r, mid).lineTo(l, mid).strokePath();
  g.fillStyle(color).fillTriangle(l - a, mid, l + a * 0.6, mid - a, l + a * 0.6, mid + a);
  return w;
}

/**
 * Skip, bottom right (Opening, the act card, every cue list, the reveal): the word, then the Return key with a keyboard or
 * the skip icon on a touch screen. A click, a tap, Enter on keyboard focus, or the caller's own Enter key acts. The
 * container's size is set. `inFrame`: the desktop act card, whose frame reaches 43 px in, keeps it inside the frame.
 */
export function skipButton(scene: Phaser.Scene, onSkip: () => void, inFrame = false): Phaser.GameObjects.Container {
  const phone = K > 1, css = scene.scale.displayScale.x; // game px per CSS px
  // From the screen's corner: a phone 20 CSS px from the right and 18 from the bottom, a desktop 40 px (stage 5c, rule 1).
  const size = phone ? UI.label : px(18), gap = px(8);
  const mRight = phone ? 20 * css : inFrame ? 56 : 40, mBottom = phone ? 18 * css : inFrame ? 56 : 40;
  const label = scene.add.text(0, 0, t('Skip'), {
    fontFamily: fontFor(getLanguage()), fontSize: phone ? UI.label : px(18), color: QUIET, shadow: { offsetY: 1, blur: 3, color: 'rgba(0,0,0,.7)', fill: true },
  }).setOrigin(0, 0.5);
  const g = scene.add.graphics();
  const draw = (color: number) => {
    g.clear();
    const x = label.width + gap;
    return x + (isTouch() ? skipIcon(g, x, 0, size * 0.62, color) : returnKey(g, x, 0, size * 0.95, color));
  };
  const w = draw(hex('#efe3c6')), h = Math.max(label.height, size);
  // The screen's corner: a phone's canvas is wider than the 1920 by 1080 page centred on it.
  const { width: cw, height: ch } = scene.scale.gameSize;
  const right = 1920 + Math.max(0, cw - 1920) / 2, bottom = 1080 + Math.max(0, ch - 1080) / 2;
  const c = scene.add.container(right - mRight - w, bottom - mBottom - h / 2, [label, g]).setSize(w, h);
  const ring = scene.add.rectangle(w / 2, 0, w + px(12), h + px(6)).setStrokeStyle(2, hex(PALETTE.gilt)).setVisible(false);
  const hit = scene.add.zone(w / 2, 0, Math.max(w + px(24), UI.touch), Math.max(h + px(12), UI.touch)).setInteractive({ useHandCursor: true });
  hit.on('pointerup', onSkip)
    .on('pointerover', () => { label.setColor(PALETTE.ivory); draw(hex(PALETTE.ivory)); })
    .on('pointerout', () => { label.setColor(QUIET); draw(hex('#efe3c6')); });
  c.add([ring, hit]);
  c.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: c, ring: (on) => ring.setVisible(on), act: onSkip }));
  return c;
}
