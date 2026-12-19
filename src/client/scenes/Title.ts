// The title screen (spec: Screens, title and opening; board Title): the night drive art over the whole page, the name in
// the upper third, Continue and New game (or See the reveal and Play again after a finished night), one line about the save, a settings
// cog in the bottom right corner and the credit bottom left. New game over a save asks first, in place of the buttons.
import * as Phaser from 'phaser';
import type { PublicContent } from '../../shared/content.ts';
import { getState, newNight } from '../api.ts';
import { has } from '../assets.ts';
import { firstTime, getFilmAt, setFilmAt } from '../prefs.ts';
import { fontFor, getLanguage, t } from '../i18n.ts';
import { unlockMusic } from '../music.ts';
import { iphoneTip, unlockAudio } from '../platform.ts';
import { button, type ButtonKind } from '../ui/Button.ts';
import { load } from '../ui/CuePlayer.ts';
import { focusable } from '../ui/focus.ts';
import { hex, K, PALETTE, px, TEXT, TITLE_SERIF, UI } from '../ui/styles.ts';
import { startReveal } from './Case.ts';
import { openPanel } from './Panel.ts';

const ART = 'images/film/house-night.png';

/** The menu bar, after the start tap, unless it is up already. */
const hud = (scene: Phaser.Scene) => { if (!scene.scene.isActive('Hud')) scene.scene.launch('Hud'); };

/** Goes on with the night, in the room where the cat is. */
export const play = (scene: Phaser.Scene) => scene.scene.start('Room');

/** The canvas round the centred page, in page pixels: wider than 1920 on a long phone, taller on a 4:3 screen. */
const canvasBox = (scene: Phaser.Scene) => {
  const { width: w, height: h } = scene.scale.gameSize;
  return { x: (1920 - w) / 2, y: (1080 - h) / 2, w, h };
};

/** A plain dark page, for shell screens before their picture loads; it fills the canvas, so there are no black bars. */
export function backdrop(scene: Phaser.Scene) {
  const c = canvasBox(scene);
  scene.add.rectangle(c.x, c.y, c.w, c.h, 0x100c09).setOrigin(0);
}

/** A loaded picture covering the whole canvas, centred on the page; returns it. */
export function cover(scene: Phaser.Scene, file: string): Phaser.GameObjects.Image {
  const img = scene.add.image(960, 540, file), c = canvasBox(scene);
  return img.setScale(Math.max(c.w / img.width, c.h / img.height));
}

export type TitleAction = 'continue' | 'new' | 'again' | 'reveal';
/**
 * The buttons under the name, left to right, labels translated: Continue only over a save; New game is primary without one.
 * After a finished night: See the reveal (the case is saved before the reveal plays, so a reload must still reach it), then Play again.
 */
export function titleButtons(saved: boolean, finished: boolean): { label: string; kind: ButtonKind; action: TitleAction }[] {
  if (saved && finished) return [{ label: t('See the reveal'), kind: 'primary', action: 'reveal' }, { label: t('Play again'), kind: 'secondary', action: 'again' }];
  if (saved) return [{ label: t('Continue'), kind: 'primary', action: 'continue' }, { label: t('New game'), kind: 'secondary', action: 'new' }];
  return [{ label: t('New game'), kind: 'primary', action: 'new' }];
}

export class Title extends Phaser.Scene {
  constructor() { super('Title'); }

  async create() {
    backdrop(this);
    const fontFamily = fontFor(getLanguage());
    const pub = this.registry.get('content') as PublicContent;
    const art = this.add.container(0, 0);
    if (has(ART)) void load(this, ART).then(() => { if (art.active) art.add(cover(this, ART)); });
    // Shade the art so ivory text reads: darker at the top (the name) and the bottom (the credit). A phone's larger name
    // reaches down over the house, so its shade stays darker further down.
    const c = canvasBox(this), [top, mid] = K > 1 ? [0.82, 0.5] : [0.7, 0.15];
    this.add.graphics().fillGradientStyle(0x0b0806, 0x0b0806, 0x0b0806, 0x0b0806, top, top, mid, mid).fillRect(c.x, 0, c.w, 760)
      .fillGradientStyle(0x0b0806, 0x0b0806, 0x0b0806, 0x0b0806, mid, mid, 0.75, 0.75).fillRect(c.x, 760, c.w, 320);

    this.add.rectangle(960, 230, px(120), 2, hex(PALETTE.gilt));
    const name = this.add.text(960, 260, t('The Cat of Styles'), { fontFamily: TITLE_SERIF, fontSize: TEXT.title * 2.6, color: PALETTE.ivory, align: 'center' }).setOrigin(0.5, 0);
    this.add.text(960, name.y + name.height + px(12), t(pub.intro.titleCaption), {
      fontFamily, fontStyle: 'italic', fontSize: px(19), color: PALETTE.ivory, align: 'center', wordWrap: { width: 1600, useAdvancedWrap: true },
    }).setOrigin(0.5, 0);
    const small = { fontFamily, fontSize: px(14), color: PALETTE.paper, wordWrap: { width: 1300, useAdvancedWrap: true } };
    const credit = this.add.text(px(120), 1080 - px(32), t("After Agatha Christie's The Mysterious Affair at Styles (1920)"), small).setOrigin(0, 1); // the credit line (spec §14)
    const tip = iphoneTip();
    // The music's credit (CC BY-SA 4.0 asks for it), one line above the book's.
    const music = this.add.text(px(120), credit.y - credit.height - px(4), t('Music: Debussy, Rêverie, played by Luis Kolodin (CC BY-SA 4.0)'), small).setOrigin(0, 1).setAlpha(0.85);
    if (tip && firstTime('iphone')) this.add.text(px(120), music.y - music.height - px(8), tip, small).setOrigin(0, 1);
    const d = Math.max(px(28), UI.touch); // the cog's touch area; the canvas corner, which on a long phone lies past the page
    gear(this, c.x + c.w - d / 2 - px(6), c.y + c.h - d / 2 - px(6), () => openPanel(this, 'settings'));

    const { saved, state } = await getState();
    if (!this.sys.isActive()) return;
    let row: Phaser.GameObjects.GameObject[] = []; // top level, so the e2e scripts find each button by its label
    let starting = false; // a double tap must not start two nights
    const start = async (fresh: boolean, reveal = false) => {
      if (starting) return;
      starting = true;
      void unlockAudio(); // first, inside the tap: an iPhone unlocks sound only in the same gesture
      unlockMusic();
      hud(this); // Settings' restart stops the menu bar, so every start launches it again
      if (reveal) return startReveal(this.game, getFilmAt('reveal'));
      // An intro a reload cut short goes on from its part (prefs.ts); otherwise Continue goes to the room.
      const at = getFilmAt('intro');
      if (!fresh) return at === undefined ? play(this) : this.scene.start('Opening', { from: at });
      await newNight();
      setFilmAt('intro', 0);
      this.scene.start('Opening');
    };
    /** One centred row of buttons at y 640 (the smoke test taps there), one line under it (`ask`: the larger ivory question). */
    const lay = (items: { label: string; kind: ButtonKind; go: () => void }[], under?: string, ask = false) => {
      for (const o of row) o.destroy();
      const gap = px(16);
      const made = items.map((b) => button(this, 0, 640, b.label, b.go, { kind: b.kind, width: px(150) }));
      const widths = made.map((b) => b.getBounds().width - 2 * px(3)); // the bounds hold the hidden focus ring
      let x = 960 - (widths.reduce((a, b) => a + b, 0) + gap * (made.length - 1)) / 2;
      made.forEach((b, i) => { b.setX(x + widths[i] / 2); x += widths[i] + gap; });
      row = [...made];
      if (under) row.push(this.add.text(960, 640 + px(40), under, { ...small, align: 'center', ...(ask ? { fontSize: px(17), color: PALETTE.ivory } : {}) }).setOrigin(0.5, 0));
    };
    const main = () => lay(titleButtons(saved, !!state.accusation.ending).map((b) => ({
      ...b,
      go: b.action === 'continue' ? () => void start(false) : b.action === 'reveal' ? () => void start(false, true)
        : b.action === 'new' && saved ? confirm : () => void start(true),
    })), saved ? t('Progress saved on this device') : undefined);
    const confirm = () => lay([
      { label: t('Keep playing'), kind: 'secondary', go: main },
      { label: t('Start again'), kind: 'primary', go: () => void start(true) },
    ], t('Start again? Your saved game will be lost.'), true);
    main();
  }
}

/** The settings cog (board Title): a plain gilt cog of eight teeth, no plate, with a ring on hover and keyboard focus. */
function gear(scene: Phaser.Scene, x: number, y: number, onClick: () => void) {
  const R = px(14), r = R * 0.74, d = Math.max(2 * R, UI.touch), step = Math.PI / 4;
  const points: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < 8; i++) {
    const a = i * step; // each tooth: up its flank to the tip, across, and down to the root
    for (const [k, rad] of [[-0.5, r], [-0.3, R], [0.3, R], [0.5, r]] as const) points.push(new Phaser.Math.Vector2(Math.cos(a + k * step) * rad, Math.sin(a + k * step) * rad));
  }
  const g = scene.add.graphics().fillStyle(hex(PALETTE.giltLight)).fillPoints(points, true).fillStyle(0x0b0806).fillCircle(0, 0, R * 0.32);
  const ring = scene.add.circle(0, 0, R + px(6)).setStrokeStyle(2, hex(PALETTE.gilt)).setVisible(false);
  const hit = scene.add.zone(0, 0, d, d).setInteractive({ useHandCursor: true });
  const c = scene.add.container(x, y, [ring, g, hit]);
  let over = false, focused = false;
  const show = () => ring.setVisible(over || focused);
  hit.on('pointerover', () => { over = true; show(); }).on('pointerout', () => { over = false; show(); }).on('pointerup', onClick);
  c.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: c, ring: (f) => { focused = f; show(); }, act: onClick }));
  return c;
}
