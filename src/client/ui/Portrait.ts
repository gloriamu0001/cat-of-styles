// Portraits (spec: Shared components, Portrait; board Speech): an oval or round crop on #F6EEE1, the picture covering
// it from the top with padding (9 % above, 7 % at the sides) so heads are never cut, in a gilt ring. One rule for every size.
import type * as Phaser from 'phaser';
import { has } from '../assets.ts';
import { paint } from './paint.ts';
import { PALETTE } from './styles.ts';

export interface PortraitOptions {
  w: number;
  /** Default w: a circle. */
  h?: number;
  /** The gilt ring and its dark halo (default true). */
  ring?: boolean;
}

/**
 * A portrait from the loaded picture `file`, centred on (x, y). A picture that is missing or not loaded yet gives a grey
 * head-and-shoulders silhouette.
 */
export function portrait(scene: Phaser.Scene, x: number, y: number, file: string, opts: PortraitOptions): Phaser.GameObjects.Image {
  const w = opts.w, h = opts.h ?? opts.w, ring = opts.ring ?? true, m = ring ? 10 : 0;
  const ready = has(file) && scene.textures.exists(file);
  const key = paint(scene, `ui:portrait:${ready ? file : '-'}:${w}x${h}:${ring}`, w + 2 * m, h + 2 * m, (c) => {
    const cx = m + w / 2, cy = m + h / 2;
    const oval = (grow = 0) => { c.beginPath(); c.ellipse(cx, cy, w / 2 + grow, h / 2 + grow, 0, 0, Math.PI * 2); };
    if (ring) {
      c.save();
      c.shadowColor = 'rgba(0,0,0,.5)'; c.shadowBlur = 12; c.shadowOffsetY = 4;
      oval(5); c.fillStyle = 'rgba(184,146,74,.6)'; c.fill();
      c.restore();
      oval(4); c.fillStyle = 'rgba(16,12,9,.85)'; c.fill();
    }
    c.save();
    oval(); c.clip();
    c.fillStyle = PALETTE.portraitBg;
    c.fillRect(m, m, w, h);
    if (ready) {
      const img = scene.textures.get(file).getSourceImage() as HTMLImageElement;
      const bw = w * 0.86, bh = h * 0.91; // the box inside the padding
      const s = Math.max(bw / img.width, bh / img.height); // cover, anchored at the top
      const sw = bw / s, sh = bh / s;
      c.drawImage(img, (img.width - sw) / 2, 0, sw, sh, m + w * 0.07, m + h * 0.09, bw, bh);
    } else {
      c.fillStyle = '#8a8a8a';
      c.beginPath(); c.arc(cx, m + h * 0.4, w * 0.2, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse(cx, m + h * 0.98, w * 0.36, h * 0.32, 0, 0, Math.PI * 2); c.fill();
    }
    c.restore();
    if (ring) { oval(-1); c.lineWidth = 2; c.strokeStyle = PALETTE.gilt; c.stroke(); }
  });
  return scene.add.image(x, y, key);
}
