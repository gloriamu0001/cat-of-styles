// Buttons (spec: Shared components, Buttons; board Style). Primary: oxblood, ivory text, the one action of a window.
// Secondary: ivory, ink text, a mahogany line. 46 board px tall, radius 4, a gilt ring on hover and keyboard focus.
import * as Phaser from 'phaser';
import { fontFor, getLanguage } from '../i18n.ts';
import { focusable } from './focus.ts';
import { hex, PALETTE, px, RADIUS, UI } from './styles.ts';

export type ButtonKind = 'primary' | 'secondary';
export interface ButtonOptions {
  kind?: ButtonKind;
  /** At least this wide (game px); the label sets the width otherwise. */
  width?: number;
  /** Its height and label size (game px); 46 and 17 board px otherwise. */
  height?: number;
  fontSize?: number;
  /** False greys it out and ignores clicks (setEnabled changes it later). */
  enabled?: boolean;
}
export type Button = Phaser.GameObjects.Container & { setEnabled(on: boolean): Button };

const LOOK: Record<ButtonKind, { fill: string; line: string; text: string }> = {
  primary: { fill: PALETTE.oxblood, line: PALETTE.gilt, text: '#f6e7b8' },
  secondary: { fill: PALETTE.ivory, line: PALETTE.mahogany, text: PALETTE.ink },
};

/** A button centred on (x, y). Returns its container, so callers can move, hide or grey it. */
export function button(scene: Phaser.Scene, x: number, y: number, label: string, onClick: () => void, opts: ButtonOptions = {}): Button {
  const look = LOOK[opts.kind ?? 'secondary'];
  const text = scene.add.text(0, 0, label, { fontFamily: fontFor(getLanguage()), fontSize: px(17), color: look.text }).setOrigin(0.5);
  if (opts.fontSize) text.setFontSize(opts.fontSize); // the caller's size, checked where it is written (tests/sizes.test.ts)
  const w = Math.max(opts.width ?? 0, text.width + 2 * px(24)), h = opts.height ?? px(46), r = RADIUS.button, gap = px(3);
  const plate = scene.add.graphics().fillStyle(hex(look.fill)).fillRoundedRect(-w / 2, -h / 2, w, h, r)
    .lineStyle(2, hex(look.line)).strokeRoundedRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, r);
  const ring = scene.add.graphics().lineStyle(3, hex(PALETTE.gilt)).strokeRoundedRect(-w / 2 - gap, -h / 2 - gap, w + 2 * gap, h + 2 * gap, r + gap).setVisible(false);
  const hit = scene.add.zone(0, 0, w, Math.max(h, UI.touch)).setInteractive({ useHandCursor: true });
  const c = scene.add.container(x, y, [ring, plate, text, hit]) as Button;
  let on = opts.enabled ?? true, over = false, focused = false;
  const show = () => ring.setVisible(on && (over || focused));
  hit.on('pointerover', () => { over = true; show(); }).on('pointerout', () => { over = false; show(); })
    .on('pointerup', () => { if (on) onClick(); });
  c.setEnabled = (value: boolean) => {
    on = value;
    c.setAlpha(on ? 1 : 0.45);
    if (on) hit.setInteractive({ useHandCursor: true }); else hit.disableInteractive();
    show();
    return c;
  };
  c.setEnabled(on);
  c.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: c, ring: (f) => { focused = f; show(); }, act: () => { if (on) onClick(); }, can: () => on }));
  return c;
}
