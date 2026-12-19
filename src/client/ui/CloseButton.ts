// The close button (spec: Shared components; boards Style, Case): a green circle, 44 board px, with an ivory ×, a gilt
// edge and an inner gilt line; a gilt ring on hover and keyboard focus.
import * as Phaser from 'phaser';
import { focusable } from './focus.ts';
import { paint } from './paint.ts';
import { hex, PALETTE, px, UI } from './styles.ts';

/** A close button centred on (x, y). Returns its container. */
export function closeButton(scene: Phaser.Scene, x: number, y: number, onClick: () => void): Phaser.GameObjects.Container {
  const d = Math.max(px(44), UI.touch), r = d / 2, m = 8; // m: room for the drop shadow
  const key = paint(scene, `ui:close:${d}`, d + 2 * m, d + 2 * m, (c) => {
    const o = r + m;
    c.save();
    c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 10; c.shadowOffsetY = 3;
    c.fillStyle = PALETTE.green;
    c.beginPath(); c.arc(o, o, r, 0, Math.PI * 2); c.fill();
    c.restore();
    c.lineWidth = 2; c.strokeStyle = PALETTE.gilt;
    c.beginPath(); c.arc(o, o, r - 1, 0, Math.PI * 2); c.stroke();
    c.lineWidth = 1; c.strokeStyle = 'rgba(184,146,74,.6)';
    c.beginPath(); c.arc(o, o, r - 5.5, 0, Math.PI * 2); c.stroke();
    const a = d * 0.17; // the × of the boards' 20 px icon in a 48 px circle
    c.strokeStyle = PALETTE.paper; c.lineWidth = Math.max(2.5, d / 20); c.lineCap = 'round';
    c.beginPath(); c.moveTo(o - a, o - a); c.lineTo(o + a, o + a); c.moveTo(o + a, o - a); c.lineTo(o - a, o + a); c.stroke();
  });
  const ring = scene.add.circle(0, 0, r + 5).setStrokeStyle(3, hex(PALETTE.gilt)).setVisible(false);
  const face = scene.add.image(0, 0, key);
  const hit = scene.add.zone(0, 0, d, d).setInteractive({ useHandCursor: true });
  const c = scene.add.container(x, y, [ring, face, hit]);
  let over = false, focused = false;
  const show = () => ring.setVisible(over || focused);
  hit.on('pointerover', () => { over = true; show(); }).on('pointerout', () => { over = false; show(); }).on('pointerup', onClick);
  c.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: c, ring: (f) => { focused = f; show(); }, act: onClick }));
  return c;
}
