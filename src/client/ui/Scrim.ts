// The scrim (spec: Shared components): the dimmed page behind every window, rgba(20,14,10,.62). It takes every click
// meant for what lies below; a press and release on it closes the window on top.
import type * as Phaser from 'phaser';
import { clickBeside } from './beside.ts';

/** A full-page scrim. With `onClick`, a click on it (pressed and released there) calls it. Cleans up when destroyed. */
export function scrim(scene: Phaser.Scene, onClick?: () => void): Phaser.GameObjects.Rectangle {
  // Past the page on every side: a screen of another shape shows canvas round the page (main.ts, Scale.EXPAND).
  const s = scene.add.rectangle(-1920, -1080, 3 * 1920, 3 * 1080, 0x140e0a, 0.62).setOrigin(0).setInteractive();
  if (onClick) s.once('destroy', clickBeside(scene.input, s, onClick));
  return s;
}
