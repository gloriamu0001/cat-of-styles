// Chips (spec: Shared components, Chips): small ivory pills with a gilt line, for tags such as a room or a person.
import type * as Phaser from 'phaser';
import { fontFor, getLanguage } from '../i18n.ts';
import { hex, PALETTE, px, RADIUS } from './styles.ts';

/** A chip with its top-left corner at (x, y); `fill` and `color` change the pill and its text. Its size is set (width, height). */
export function chip(scene: Phaser.Scene, x: number, y: number, label: string, opts: { fill?: string; color?: string } = {}): Phaser.GameObjects.Container {
  const text = scene.add.text(px(10), px(3), label, { fontFamily: fontFor(getLanguage()), fontSize: px(14), color: opts.color ?? PALETTE.ink });
  const w = Math.ceil(text.width + 2 * px(10)), h = Math.ceil(text.height + 2 * px(3));
  const pill = scene.add.graphics().fillStyle(hex(opts.fill ?? PALETTE.ivoryLight)).fillRoundedRect(0, 0, w, h, RADIUS.button)
    .lineStyle(1.5, hex(PALETTE.gilt)).strokeRoundedRect(0.75, 0.75, w - 1.5, h - 1.5, RADIUS.button);
  return scene.add.container(x, y, [pill, text]).setSize(w, h);
}
