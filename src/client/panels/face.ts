// A round portrait with a gold ring, for the menu bar and the panels.
import type * as Phaser from 'phaser';
import { portrait } from '../../shared/cues.ts';
import { has } from '../assets.ts';
import { PALETTE } from '../ui/styles.ts';

/** The picture a face is cut from: the cat's figure, else the person's portrait. */
export const faceFile = (id: string): string => (id === 'cat' ? 'images/character/crumpet.png' : portrait(id));

/**
 * A round picture of diameter `d` centred on (x, y), cut from a square at the top of the picture (8 % down), with a
 * 4 px gold ring. Drawn once into a canvas texture, so it works with any renderer. A missing picture, or Mr Cavendish
 * (he is dead and has no portrait), gives a grey head-and-shoulders silhouette on cream.
 */
export function face(scene: Phaser.Scene, id: string, x: number, y: number, d: number): Phaser.GameObjects.Image {
  const key = `face:${id}:${d}`;
  if (!scene.textures.exists(key)) {
    const file = faceFile(id);
    const tex = scene.textures.createCanvas(key, d, d)!;
    const c = tex.context;
    const r = d / 2;
    c.save();
    c.beginPath();
    c.arc(r, r, r - 2, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = PALETTE.cream;
    c.fillRect(0, 0, d, d);
    if (id !== 'cavendish' && has(file) && scene.textures.exists(file)) {
      const img = scene.textures.get(file).getSourceImage() as HTMLImageElement;
      const side = Math.min(img.width, img.height);
      c.drawImage(img, (img.width - side) / 2, Math.min(img.height * 0.08, img.height - side), side, side, 0, 0, d, d);
    } else {
      c.fillStyle = '#8a8a8a';
      c.beginPath();
      c.arc(r, d * 0.4, d * 0.2, 0, Math.PI * 2); // head
      c.fill();
      c.beginPath();
      c.ellipse(r, d * 0.98, d * 0.36, d * 0.32, 0, 0, Math.PI * 2); // shoulders
      c.fill();
    }
    c.restore();
    c.strokeStyle = PALETTE.gold;
    c.lineWidth = 4;
    c.beginPath();
    c.arc(r, r, r - 2, 0, Math.PI * 2);
    c.stroke();
    tex.refresh();
  }
  return scene.add.image(x, y, key);
}
