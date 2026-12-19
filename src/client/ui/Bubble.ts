// The speech bubble (spec: Speech; boards Speech, Main, Style): a see-through green box with a thin gilt line, radius 12,
// at most 360 board px wide and only as wide as its words need (stage 5b, rule 5), ivory 18 px text, no tail. The cat's
// bubble has a row of its steps under the words (the current one in ivory, done ones marked, the rest faded), and a long
// line shows "1 of 2" with a small arrow that ends where the words end. CuePlayer cuts the pages (speechPages.ts).
import type * as Phaser from 'phaser';
import { fontFor, getLanguage } from '../i18n.ts';
import { closeButton } from './CloseButton.ts';
import { continueMark } from './Continue.ts';
import { hex, K, px, RADIUS, UI } from './styles.ts';

const PHONE = K > 1; // a phone: the smallest text (stage 5b, rule 3)

export type StepState = 'done' | 'now' | 'next';
export interface BubbleOptions {
  /** At most this wide; default 360 board px. */
  width?: number;
  /** The cat's steps (Jump up, Sniff, Look). */
  steps?: { label: string; state: StepState }[];
  /** The page counter ("1 of 2"), shown with an arrow under the words, ending where they end. */
  page?: string;
  /** Drawn on its own row under the words (Poirot's "Clearer hint? Yes / No"): its left edge at x 0, centred on y 0, its size set. */
  tail?: Phaser.GameObjects.Container;
  /** The line waits for the player: the continue mark (ui/Continue.ts) at the bottom right (review fix M5). */
  waits?: boolean;
  /** A small × on the top right corner that calls this (Poirot's hint, review fix M5). */
  close?: () => void;
}

const TEXT = '#f3ead6', QUIET = 'rgba(232,216,180,.72)';

/** The words' style in a bubble at most `w` wide; CuePlayer measures its pages with it. */
export const bubbleStyle = (w = px(360)): Phaser.Types.GameObjects.Text.TextStyle => ({
  fontFamily: fontFor(getLanguage()), fontSize: PHONE ? UI.text : px(18), color: TEXT, lineSpacing: PHONE ? 10 : px(7), wordWrap: { width: w - 2 * px(18), useAdvancedWrap: true },
  shadow: { offsetY: 1, blur: 2, color: 'rgba(0,0,0,.35)', fill: true },
});

/** Puts `tail` on its own row under `body`, starting at `left` (stage 5c, F7). Returns the new bottom. */
export function placeTail(body: Phaser.GameObjects.Text, tail: Phaser.GameObjects.Container, left: number, gap: number): number {
  tail.setPosition(left, body.y + body.height + gap + tail.height / 2);
  return tail.y + tail.height / 2;
}

/** A bubble with its top-left corner at (x, y). Its size is set (width, height), so callers can keep it on the page. */
export function bubble(scene: Phaser.Scene, x: number, y: number, text: string, opts: BubbleOptions = {}): Phaser.GameObjects.Container {
  const font = fontFor(getLanguage());
  const maxW = opts.width ?? px(360), padX = px(18), padT = px(12), padB = px(11);
  const body = scene.add.text(padX, padT, text, bubbleStyle(maxW));
  const parts: Phaser.GameObjects.GameObject[] = [body];
  let bottom = body.y + body.height, right = padX + body.width;
  if (opts.tail) {
    bottom = placeTail(body, opts.tail, padX, px(10));
    right = Math.max(right, opts.tail.x + opts.tail.width);
    parts.push(opts.tail);
  }
  if (opts.steps?.length) {
    let sx = padX;
    const sy = bottom + px(7);
    let rowH = 0;
    for (const s of opts.steps) {
      const d = px(6);
      const mark = scene.add.rectangle(sx + d / 2, 0, d, d, hex(s.state === 'now' ? TEXT : '#c9a862'), s.state === 'next' ? 0 : 1).setAngle(45);
      if (s.state === 'next') mark.setStrokeStyle(1.5, 0xe8d8b4, 0.7);
      const label = scene.add.text(sx + d + px(5), sy, s.label, { fontFamily: font, fontSize: px(14), color: s.state === 'now' ? TEXT : QUIET, fontStyle: s.state === 'now' ? 'bold' : 'normal' });
      mark.setY(sy + label.height / 2);
      parts.push(mark, label);
      sx = label.x + label.width + px(12);
      rowH = Math.max(rowH, label.height);
    }
    bottom = sy + rowH;
    right = Math.max(right, sx - px(12));
  }
  if (opts.page) {
    // The counter and its arrow end where the words end, so they add no width.
    const a = px(5);
    const page = scene.add.text(0, bottom + px(6), opts.page, { fontFamily: font, fontSize: px(14), color: QUIET }).setOrigin(1, 0);
    const end = Math.max(padX + body.width, padX + page.width + px(4) + 2 * a);
    page.setX(end - 2 * a - px(4));
    const ay = page.y + page.height / 2;
    parts.push(page, continueMark(scene, end, ay, a, TEXT));
    bottom = page.y + page.height;
    right = Math.max(right, end);
  } else if (opts.waits) { // the continue mark alone, on its own small row, ending where the words end
    const a = px(5), end = Math.max(padX + body.width, right), ay = bottom + px(6) + a;
    parts.push(continueMark(scene, end, ay, a, TEXT));
    bottom = ay + a;
    right = Math.max(right, end);
  }
  const w = Math.ceil(right + padX), h = Math.ceil(bottom + padB);
  const plate = scene.add.graphics().fillStyle(0x16281f, 0.78).fillRoundedRect(0, 0, w, h, RADIUS.bubble)
    .lineStyle(1.5, 0xc9a862, 0.55).strokeRoundedRect(0.75, 0.75, w - 1.5, h - 1.5, RADIUS.bubble);
  const c = scene.add.container(x, y, [plate, ...parts]).setSize(w, h);
  if (opts.close) c.add(closeButton(scene, w, 0, opts.close).setScale(PHONE ? 0.8 : 0.7)); // on the corner, half outside
  return c;
}
