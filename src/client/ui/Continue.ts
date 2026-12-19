// The continue mark (review fix M5, 2026-12-18): one standard sign on every line, bubble, subtitle or page that waits for
// the player's click (a `wait` cue, Speech advance: Manual, the reveal's last line). A small gilt triangle pointing on,
// at the bottom right of the words, breathing slowly so it reads as "your turn". The page counter ("1 of 2") ends in the
// same triangle.
import type * as Phaser from 'phaser';
import { hex, px, reducedMotion } from './styles.ts';

export const CONTINUE_COLOR = '#f3ead6';

/** The mark, its right edge at x and centred on y, `a` its half height. Breathes unless motion is reduced. */
export function continueMark(scene: Phaser.Scene, x: number, y: number, a = px(6), color = CONTINUE_COLOR): Phaser.GameObjects.Triangle {
  const tri = scene.add.triangle(0, 0, x - a * 2, y - a, x - a * 2, y + a, x, y, hex(color)).setOrigin(0).setName('continue-mark');
  if (!reducedMotion()) scene.tweens.add({ targets: tri, alpha: { from: 1, to: 0.35 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  return tri;
}
