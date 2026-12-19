// Shapes drawn once into a canvas texture: real blur shadows, half-pixel lines and rounded paths in any renderer.
import type * as Phaser from 'phaser';

/** Draws `w` by `h` game pixels with `draw` into a texture named `key` (once; later calls reuse it) and returns the key. */
export function paint(scene: Phaser.Scene, key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): string {
  if (!scene.textures.exists(key)) {
    const tex = scene.textures.createCanvas(key, Math.ceil(w), Math.ceil(h))!;
    draw(tex.context);
    tex.refresh();
  }
  return key;
}

/** A rounded rectangle path (radius 0 for square corners), filled and stroked by the caller. */
export function box(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[] = 0): CanvasRenderingContext2D {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  return c;
}

/** A line of `width` along the inside of a rectangle, `inset` pixels in: the boards' `inset 0 0 0 Npx` rules. */
export function insetLine(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, inset: number, width: number, color: string, r: number | number[] = 0): void {
  c.save();
  c.strokeStyle = color;
  c.lineWidth = width;
  const d = inset + width / 2;
  box(c, x + d, y + d, w - 2 * d, h - 2 * d, r).stroke();
  c.restore();
}

/** An SVG path of the boards' 24 by 24 icons, stroked at `size` game pixels. */
export function icon(c: CanvasRenderingContext2D, d: string, x: number, y: number, size: number, color: string, stroke = 1.6): void {
  c.save();
  c.translate(x, y);
  c.scale(size / 24, size / 24);
  c.strokeStyle = color;
  c.lineWidth = stroke;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke(new Path2D(d));
  c.restore();
}
