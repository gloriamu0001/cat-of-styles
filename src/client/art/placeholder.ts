// A missing picture (not generated yet) draws as a labelled box in the palette, never a crash.
import type * as Phaser from 'phaser';
import { PALETTE, SERIF, TEXT } from '../ui/styles.ts';

export interface PlaceholderSpec { w: number; h: number; fill: string; stroke: string; label: string }

/** The shape to draw. Free of Phaser, so tests can check it. */
export const placeholder = (w: number, h: number, label: string): PlaceholderSpec =>
  ({ w, h, fill: PALETTE.wallLight, stroke: PALETTE.gold, label });

/** Draws the spec with its top-left corner at (x, y). */
export function drawPlaceholder(scene: Phaser.Scene, x: number, y: number, p: PlaceholderSpec): Phaser.GameObjects.GameObject[] {
  const hex = (s: string) => parseInt(s.slice(1), 16);
  const box = scene.add.rectangle(x, y, p.w, p.h, hex(p.fill), 0.85).setOrigin(0).setStrokeStyle(3, hex(p.stroke));
  const label = scene.add.text(x + p.w / 2, y + p.h / 2, p.label, {
    fontFamily: SERIF, fontStyle: 'italic', fontSize: TEXT.body, color: PALETTE.cream, align: 'center', wordWrap: { width: Math.max(p.w - 20, 200) },
  }).setOrigin(0.5);
  return [box, label];
}
