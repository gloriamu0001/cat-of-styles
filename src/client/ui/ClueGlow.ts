// The clue glow (spec: Clue glow, Cues; boards Main, Cues): a gilt ring round a thing you can look at. A faint breath every
// 6 s (4 s on a phone, which has no hover), a strong ring on hover, a steady ring on the thing a hint points at,
// nothing on things not yet usable or already seen. With reduced motion there is no breath.
import type * as Phaser from 'phaser';
import { paint } from './paint.ts';
import { K, reducedMotion } from './styles.ts';

export type GlowState = 'off' | 'breathe' | 'strong' | 'steady';
export interface ClueGlow { image: Phaser.GameObjects.Image; set: (s: GlowState) => void; state: () => GlowState }

/** The drawn ellipse is this share of the box (decision 10: one third smaller); the click area keeps the whole box. */
export const GLOW_SIZE = 2 / 3;

/** A glow round an ellipse of GLOW_SIZE times `w` by `h` centred on (x, y), starting in `state` (default 'breathe'). */
export function clueGlow(scene: Phaser.Scene, x: number, y: number, w: number, h: number, state: GlowState = 'breathe'): ClueGlow {
  const m = 60, ew = w * GLOW_SIZE, eh = h * GLOW_SIZE; // the margin holds the wider halo
  const key = paint(scene, `ui:glow:${Math.round(w)}x${Math.round(h)}`, ew + 2 * m, eh + 2 * m, (c) => {
    c.beginPath(); c.ellipse(m + ew / 2, m + eh / 2, ew / 2, eh / 2, 0, 0, Math.PI * 2);
    c.save();
    c.shadowColor = 'rgba(240,214,150,.7)'; c.shadowBlur = 45; // softer than the boards' 26px glow (decision 10)
    c.lineWidth = 6; c.strokeStyle = 'rgba(240,214,150,.5)'; c.stroke();
    c.restore();
    c.lineWidth = 2.5; c.strokeStyle = 'rgba(240,214,150,.475)'; c.stroke(); // the gold line at half its old opacity
  });
  const image = scene.add.image(x, y, key);
  let now: GlowState = state, tween: Phaser.Tweens.Tween | undefined;
  const set = (s: GlowState) => {
    now = s;
    tween?.remove();
    tween = undefined;
    image.setVisible(s !== 'off' && !(s === 'breathe' && reducedMotion()));
    if (s === 'strong') image.setAlpha(1);
    else if (s === 'steady') image.setAlpha(0.85);
    else if (s === 'breathe' && image.visible) {
      image.setAlpha(0);
      tween = scene.tweens.add({ targets: image, alpha: 0.45, duration: 800, yoyo: true, ease: 'Sine.InOut', repeat: -1, repeatDelay: (K > 1 ? 4000 : 6000) - 1600 });
    }
  };
  set(state);
  image.once('destroy', () => tween?.remove());
  return { image, set, state: () => now };
}
