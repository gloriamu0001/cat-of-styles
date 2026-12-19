// The room plaque (spec: Room plaque; boards Main, Style): a green plate top left with a double gilt line, the room's
// name in italic and, under it, a small line (the act). Shows for 3 s on entering a room, then stays faint.
import type * as Phaser from 'phaser';
import { fontFor, getLanguage } from '../i18n.ts';
import { box, insetLine, paint } from './paint.ts';
import { K, PALETTE, px, reducedMotion, TITLE_SERIF, UI } from './styles.ts';

// A phone: the name a little over the text minimum and tight margins (stage 5b, board 05: much smaller than before, a
// little larger in proportion than on a desktop).
const PHONE = K > 1;

export interface PlaqueOptions {
  /** An optional small line under the name (rooms have none since round 9). */
  sub?: string;
  /** Fade to faint after 3 s (default true). */
  fade?: boolean;
}

/** A plaque with its top-left corner at (x, y) (20, 18 board px on the Main board). Returns its container. */
export function plaque(scene: Phaser.Scene, x: number, y: number, name: string, opts: PlaqueOptions = {}): Phaser.GameObjects.Container {
  const font = fontFor(getLanguage());
  const pad = PHONE ? px(9) : px(26);
  const title = scene.add.text(pad, px(PHONE ? 4 : 10), name, { fontFamily: TITLE_SERIF, fontStyle: 'italic', fontSize: PHONE ? UI.text * 1.15 : px(27), color: PALETTE.paper });
  const sub = opts.sub ? scene.add.text(pad, title.y + title.height + px(PHONE ? 0 : 1), opts.sub, { fontFamily: font, fontSize: UI.label, color: '#d9c9a3' }) : undefined;
  const w = Math.ceil(Math.max(title.width, sub?.width ?? 0) + 2 * pad), h = Math.ceil((sub ? sub.y + sub.height : title.y + title.height) + px(PHONE ? 5 : 12));
  const m = 12;
  const key = paint(scene, `ui:plaque:${w}x${h}`, w + 2 * m, h + 2 * m, (c) => {
    c.save();
    c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 16; c.shadowOffsetY = 4;
    c.fillStyle = PALETTE.green;
    box(c, m, m, w, h, 3).fill();
    c.restore();
    insetLine(c, m, m, w, h, 0, 2, PALETTE.gilt, 3);
    insetLine(c, m, m, w, h, px(5), 1.5, 'rgba(184,146,74,.6)', 3);
  });
  const c = scene.add.container(x, y, [scene.add.image(-m, -m, key).setOrigin(0), title, ...(sub ? [sub] : [])]);
  if (opts.fade ?? true) {
    scene.tweens.add({ targets: c, alpha: 0.55, delay: 3000, duration: reducedMotion() ? 1 : 600 });
  }
  c.setSize(w, h);
  return c;
}

