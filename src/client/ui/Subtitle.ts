// The subtitle (spec: Speech; board Speech): for a voice you can't see. Bottom centre, 880 board px wide, 40 px above the
// bottom edge, a dark see-through band, ivory 21 px text, the speaker's name in light gilt above it, and a named speaker's
// oval portrait at the left. One size and place for every line (stage 5b, rule 14): room for the name, two lines and the
// page counter, which ends where the words end. A phone gets the smallest text, less padding, and sits lower.
// CuePlayer cuts the pages (speechPages.ts).
import type * as Phaser from 'phaser';
import { fontFor, getLanguage } from '../i18n.ts';
import { closeButton } from './CloseButton.ts';
import { continueMark } from './Continue.ts';
import { portrait } from './Portrait.ts';
import { K, PALETTE, px, UI } from './styles.ts';

export interface SubtitleOptions {
  /** The speaker's name, shown above the line. */
  name?: string;
  /** A loaded picture for the oval portrait at the left. */
  portrait?: string;
  /** The page counter ("1 of 2"). */
  page?: string;
  /** Drawn on its own row under the words (Poirot's "Clearer hint? Yes / No"): its left edge at x 0, centred on y 0, its size set. */
  tail?: Phaser.GameObjects.Container;
  /** The line waits for the player: the continue mark at the bottom right (review fix M5). */
  waits?: boolean;
  /** A small × on the band's top right corner that calls this (Poirot's hint, review fix M5). */
  close?: () => void;
}

const PHONE = K > 1;
const PAD = PHONE ? { x: 20, t: 8, b: 6 } : { x: px(28), t: px(13), b: px(6) };
/** The band's width: 880 board px; on a phone a 1400 px band, which leaves the bottom-right corner to Skip. Inside a card's column: that column's. */
const width = () => box?.width ?? (PHONE ? 1400 : Math.min(px(880), 1920 - 2 * px(120)));
/** The gap under the band. */
export const SUBTITLE_BOTTOM = PHONE ? px(8) : px(40);
/** Where the band's bottom sits instead, while an evidence card holds it inside its frame (round 9); undefined: the page's bottom. */
let inside: number | undefined;
/**
 * Inside an evidence card (review fix S11): `bottom` the band's bottom, `column` the card's picture column it sits in (a
 * desktop: under the close-up, so the card's text has its whole height). A cat line there drops the empty name row. No
 * arguments: the page's bottom again.
 */
let box: { left: number; width: number } | undefined;
export const subtitleInside = (bottom?: number, column?: { left: number; width: number }): void => { inside = bottom; box = bottom === undefined ? undefined : column; };

/** The line's style; CuePlayer measures its pages with it. */
export const subtitleStyle = (): Phaser.Types.GameObjects.Text.TextStyle => ({
  fontFamily: fontFor(getLanguage()), fontSize: PHONE ? UI.text : px(21), color: '#f3ead6', align: 'center', lineSpacing: PHONE ? 10 : px(8),
  wordWrap: { width: width() - 2 * PAD.x, useAdvancedWrap: true },
});

/** A subtitle at the bottom of the page. Returns its container (the band's size is set). */
export function subtitle(scene: Phaser.Scene, text: string, opts: SubtitleOptions = {}): Phaser.GameObjects.Container {
  const font = fontFor(getLanguage());
  const w = width(), parts: Phaser.GameObjects.GameObject[] = [];
  const nameStyle = { fontFamily: font, fontSize: PHONE ? UI.label : px(14), fontStyle: 'bold', color: PALETTE.giltLight };
  // The fixed rows: the name, two lines, the counter. Probes measure them in this language's font.
  const probe = (s: string, style: Phaser.Types.GameObjects.Text.TextStyle) => { const p = scene.make.text({ text: s, style }, false); const h = p.height; p.destroy(); return h; };
  const nameH = probe('Ag', nameStyle), slotH = probe('Ag\nAg', { ...subtitleStyle(), wordWrap: undefined }), countH = probe('Ag', { fontFamily: font, fontSize: PHONE ? UI.label : px(14) });
  if (opts.name) parts.push(scene.add.text(w / 2, PAD.t, opts.name, nameStyle).setOrigin(0.5, 0));
  const slot = PAD.t + (inside !== undefined && !opts.name ? 0 : nameH + px(3)); // in a card, no empty name row (S11)
  const line = scene.add.text(w / 2, slot, text, subtitleStyle()).setOrigin(0.5, 0);
  line.setY(slot + Math.max(0, (slotH - line.height) / 2));
  parts.push(line);
  let bottom = Math.max(slot + slotH, line.y + line.height);
  if (opts.tail) { // on its own row under the words, centred (stage 5c, F7)
    const t = opts.tail;
    t.setPosition(w / 2 - t.width / 2, bottom + px(10) + t.height / 2);
    bottom = t.y + t.height / 2;
    parts.push(t);
  }
  if (opts.page) { // under the words, ending where the widest line ends: it adds no width
    const right = Math.max(line.x + line.width / 2, w / 2);
    const count = scene.add.text(right - px(16), bottom + px(2), opts.page, { fontFamily: font, fontSize: PHONE ? UI.label : px(14), color: 'rgba(232,216,180,.75)' }).setOrigin(1, 0);
    parts.push(count, continueMark(scene, right, count.y + count.height / 2, px(5)));
  } else if (opts.waits) {
    const right = Math.max(line.x + line.width / 2, w / 2);
    parts.push(continueMark(scene, right, bottom + px(2) + countH / 2, px(5)));
  }
  const h = Math.ceil(bottom + px(2) + countH + PAD.b);
  const band = scene.add.graphics().fillStyle(0x100c09, 0.62).fillRoundedRect(0, 0, w, h, px(10));
  const c = scene.add.container(box ? box.left : (1920 - w) / 2, (inside ?? 1080 - SUBTITLE_BOTTOM) - h, [band, ...parts]).setSize(w, h);
  if (opts.portrait) {
    const ow = px(64), oh = px(76);
    c.add(portrait(scene, -ow / 2 + px(12), h - oh / 2 + px(2), opts.portrait, { w: ow, h: oh }));
  }
  if (opts.close) c.add(closeButton(scene, w, 0, opts.close).setScale(PHONE ? 0.8 : 0.7));
  return c;
}

/** Where every one-page subtitle starts (they share one size): a card on a find keeps its text above it. */
export function subtitleTop(scene: Phaser.Scene): number {
  const probe = subtitle(scene, '');
  const y = probe.y;
  probe.destroy();
  return y;
}
