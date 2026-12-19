// The Settings window (spec: Settings; board Settings; stage 5b, board 22; stage 5c F11): a small window with the language
// as a three-part switch (each language named in the player's current one), "Speech advance: Auto / Manual", "Show the
// steps again" (stage 8) and "Game status" with Continue and Restart in the same switch style, Restart asking in place (stage 5d: no volume sliders). One column of rows,
// label left and control right, on a desktop and a phone alike. No save code: the save stays on this device.
import * as Phaser from 'phaser';
import type { GameState, PublicContent } from '../../shared/content.ts';
import { resetSave } from '../api.ts';
import { fontFor, getLanguage, LANGS, setLanguage, t } from '../i18n.ts';
import { musicSwitched } from '../music.ts';
import { getMusicOn, getWaitForMe, setMusicOn, setWaitForMe } from '../prefs.ts';
import { closePanel, type Panel } from '../scenes/Panel.ts';
import { button } from '../ui/Button.ts';
import { showStepsAgain } from '../ui/Steps.ts';
import { focusable } from '../ui/focus.ts';
import { hex, K, PALETTE, px, RADIUS, UI } from '../ui/styles.ts';
import { WINDOW, type WindowOptions } from '../ui/Window.ts';
import { PHONE_H, type Case } from '../scenes/Case.ts';
import { afterLanguage } from './model.ts';

/**
 * A new game from the title (Settings' Start again, the reveal's "Play again"): the save goes and the page loads afresh,
 * so no async step of the old game can run on (and save) afterwards. No newNight(): with no save, the title offers no
 * Continue and the opening plays.
 */
export function restartGame(): void {
  resetSave();
  location.reload();
}

const PHONE = K > 1;
/**
 * The window: small on a desktop (the board's 634 board px, a little wider for Dutch). On a phone the full width. Both are
 * as tall as the three rows with the Restart check open under them and its note, plus the side padding below (stage 5d),
 * and centred.
 */
export const look = (): WindowOptions => ({ title: t('Settings'), w: PHONE ? WINDOW.w : px(700), h: PHONE ? undefined : px(440), phoneH: PHONE_H.settings + STEPS_ROW_CSS + MUSIC_ROW_CSS });
/** The steps row (stage 8) on a phone, in CSS px, added to the fitted height of the other rows. */
const STEPS_ROW_CSS = 50;
/** The Music row on a phone, in CSS px, likewise. */
const MUSIC_ROW_CSS = 18;

/** A language's name in the player's current language (board 22, reading): "Dutch", not "Nederlands". */
export const languageName = (id: (typeof LANGS)[number]['id']): string => ({ en: t('English'), nl: t('Dutch'), zh: t('Chinese') })[id];

const ROW = PHONE ? UI.touch + px(4) : px(56), GAP = PHONE ? px(4) : px(8);

/** The Settings panel. Everything goes into the panel's window, so it fades in and closes with it. */
export function draw(scene: Phaser.Scene, pub: PublicContent, _state: GameState, _arg?: string): void {
  const panel = scene as Panel;
  const { root, paper } = panel.win;
  if (PHONE) panel.win.title?.setFontSize(UI.title); // the window's 32 board px takes a phone's rows their room
  const font = fontFor(getLanguage());
  const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { root.add(o); return o; };
  const big = { fontFamily: font, fontSize: px(17), color: PALETTE.ink, lineSpacing: px(4) };
  const small = { ...big, fontSize: UI.label }; // the note under the check
  const text = (x: number, y: number, s: string, style = big, wrap?: number) =>
    add(scene.add.text(x, y, s, { ...style, ...(wrap ? { wordWrap: { width: wrap, useAdvancedWrap: true } } : {}) }));
  const probe = add(scene.add.text(0, 0, '', big).setVisible(false)); // measures labels; the check under Start again uses it later too
  const measure = (s: string, style = big) => probe.setStyle(style).setText(s).width;
  const btnW = (s: string) => measure(s) + 2 * px(24); // as Button.ts sizes itself
  const free = () => !panel.busy;
  /** A hit area over (x, y, w, h), at least a finger tall, with a gilt ring on hover and keyboard focus. */
  const hit = (x: number, y: number, w: number, h: number, r: number, act: () => void) => {
    const g = px(3);
    const ring = add(scene.add.graphics().lineStyle(3, hex(PALETTE.gilt)).strokeRoundedRect(x - g, y - g, w + 2 * g, h + 2 * g, r + g).setVisible(false));
    const zone = add(scene.add.zone(x + w / 2, y + h / 2, w, Math.max(h, UI.touch)).setInteractive({ useHandCursor: true }));
    let over = false, focused = false;
    const show = () => ring.setVisible(over || focused);
    zone.on('pointerover', () => { over = true; show(); }).on('pointerout', () => { over = false; show(); }).on('pointerup', act);
    zone.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: zone, ring: (f) => { focused = f; show(); }, act }));
  };

  const pad = PHONE ? px(16) : px(34);
  const colW = paper.w - 2 * pad, x = paper.x + pad;
  let y = paper.y + (PHONE ? px(46) : px(84));
  const rule = () => add(scene.add.rectangle(x, y, colW, 1.5, hex(PALETTE.gilt), 0.55).setOrigin(0));

  /** Where each row starts, in the window and in root.list: the check under Restart hides the rows it covers. */
  const rows: { y: number; at: number }[] = [];
  /**
   * A row: its label on the left (in two lines when it must) and a control of cw by ch on the right, or under the label
   * when even that does not fit. `place` draws the control from its top-left corner. The row ends at the new `y`.
   */
  const row = (label: string, cw: number, ch: number, place: (cx: number, cy: number) => void) => {
    rows.push({ y, at: root.list.length });
    const l = text(x, 0, label, big, Math.max(px(40), colW - px(24) - cw));
    if (l.getWrappedText().length <= 2) {
      const h = Math.max(ROW, ch + 2 * GAP, l.height + 2 * GAP);
      l.setY(y + (h - l.height) / 2);
      place(x + colW - cw, y + (h - ch) / 2);
      y += h;
    } else {
      l.setWordWrapWidth(colW, true).setY(y + GAP);
      place(x, l.y + l.height + GAP);
      y = l.y + l.height + GAP + ch + GAP * 1.5;
    }
  };

  // Language: English, Nederlands, 中文. A switch closes the window and redraws the scene below in the new language.
  const pick = (id: (typeof LANGS)[number]['id']) => {
    if (!free() || id === getLanguage()) return;
    setLanguage(id);
    const below = panel.from;
    closePanel(scene.game);
    // The reveal is not replayed: its next captions follow the language anyway. A busy scene (a card was up) redraws
    // itself when its steps end.
    const redo = afterLanguage(below, panel.wasBusy);
    if (redo === 'redraw') (scene.game.scene.getScene(below) as Case).draw();
    if (redo === 'restart') scene.game.scene.getScene(below).scene.restart();
    scene.game.scene.getScene('Hud').scene.restart();
  };
  const segPad = PHONE ? px(10) : px(22), segH = px(46);
  /**
   * A row with a switch of `labels`, the `on()` one in oxblood (none when it is -1); a click on another calls `choose(i)`,
   * then redraws it. A rule follows unless `last`.
   */
  const switchRow = (label: string, labels: string[], on: () => number, choose: (i: number) => void, last = false) => {
    const segs = labels.map((l) => measure(l) + 2 * segPad), segsW = segs.reduce((a, b) => a + b, 0);
    row(label, segsW, segH, (cx, cy) => {
      const r = RADIUS.button;
      const g = add(scene.add.graphics());
      const words = labels.map((l, i) => text(cx + segs.slice(0, i).reduce((a, b) => a + b, 0) + segs[i] / 2, cy + segH / 2, l).setOrigin(0.5));
      const draw = () => {
        g.clear().fillStyle(hex(PALETTE.ivoryLight)).fillRoundedRect(cx, cy, segsW, segH, r);
        let sx = cx;
        labels.forEach((_, i) => {
          const sw = segs[i], first = i === 0, last = i === labels.length - 1;
          if (i === on()) g.fillStyle(hex(PALETTE.oxblood)).fillRoundedRect(sx, cy, sw, segH, { tl: first ? r : 0, bl: first ? r : 0, tr: last ? r : 0, br: last ? r : 0 });
          if (!first) g.fillStyle(hex(PALETTE.gilt)).fillRect(sx, cy, 1.5, segH);
          words[i].setColor(i === on() ? '#f6e7b8' : PALETTE.ink);
          sx += sw;
        });
        g.lineStyle(1.5, hex(PALETTE.gilt)).strokeRoundedRect(cx + 0.75, cy + 0.75, segsW - 1.5, segH - 1.5, r);
      };
      draw();
      let sx = cx;
      labels.forEach((_, i) => { hit(sx, cy, segs[i], segH, r, () => { if (free() && i !== on()) { choose(i); if (g.active) draw(); } }); sx += segs[i]; });
    });
    if (!last) rule();
  };
  switchRow(t('Language'), LANGS.map((l) => languageName(l.id)), () => LANGS.findIndex((l) => l.id === getLanguage()), (i) => pick(LANGS[i].id));

  const bh = px(46); // a button's height
  // Speech advance (rule 15): Auto, a line goes on when its voice ends; Manual, it waits for the player.
  switchRow(t('Speech advance'), [t('Auto'), t('Manual')], () => (getWaitForMe() ? 1 : 0), (i) => setWaitForMe(i === 1));

  // Music: the quiet piano piece in the game (music.ts), on by default.
  switchRow(t('Music'), [t('On'), t('Off')], () => (getMusicOn() ? 0 : 1), (i) => { setMusicOn(i === 0); musicSwitched(i === 0); });

  // The quick instructions (stage 8, decision 14): the steps show again in the room, once this window closes.
  const againSteps = t('Show the steps again');
  row(t('Quick instructions'), btnW(againSteps), bh, (cx, cy) => add(button(scene, cx + btnW(againSteps) / 2, cy + bh / 2, againSteps, () => {
    if (!free()) return;
    panel.win.close();
    showStepsAgain(scene.game);
  })));
  rule();

  // Game status (F11): Continue goes back to the game; Restart opens the check in place, so no second window pops up.
  const againL = t('Restart');
  switchRow(t('Game status'), [t('Continue'), againL], () => -1, (i) => {
    if (i === 0) panel.win.close();
    else ask(t('Your saved game will be lost.'), t('Keep playing'), againL, restartGame);
  }, true);
  const status = rows.at(-1)!, end = root.list.length;
  const stays = text(x + colW, 0, t('Your language stays.'), small).setOrigin(1, 0).setAlpha(0.8).setVisible(false);
  let box: Phaser.GameObjects.Container | undefined;
  /** The check under Start again: the question, a way back and the oxblood way on. */
  function ask(question: string, backL: string, goL: string, go: () => void) {
    box?.destroy();
    const inner = PHONE ? px(8) : px(18), bw = btnW(backL) + px(12) + btnW(goL);
    const qw = colW - 2 * inner - bw - px(16), beside = qw >= px(220); // the question left of the buttons, or above them
    const q = scene.add.text(x + inner + px(3), 0, question, { ...big, wordWrap: { width: beside ? qw : colW - 2 * inner, useAdvancedWrap: true } });
    const tall = bw > colW - 2 * inner; // the two buttons one above the other (a phone)
    const bsH = tall ? 2 * bh + px(12) : bh;
    const h = beside ? Math.max(q.height, bh) + 2 * inner : q.height + px(12) + bsH + 2 * inner;
    // In place of the Game status row; moved up over the rows above when the paper ends first (a phone), hiding them.
    const boxY = Math.min(status.y, paper.y + paper.h - pad / 2 - h - px(14) - stays.height);
    const from = rows.findLast((r) => r.y <= boxY)!.at;
    q.setY(beside ? boxY + (h - q.height) / 2 : boxY + inner);
    const by = beside ? boxY + h / 2 : q.y + q.height + px(12) + bh / 2, bx = x + colW - inner - bw;
    const backAt = tall ? { x: x + inner + px(3) + btnW(backL) / 2, y: by } : { x: bx + btnW(backL) / 2, y: by };
    const goAt = tall ? { x: x + inner + px(3) + btnW(goL) / 2, y: by + bh + px(12) } : { x: bx + bw - btnW(goL) / 2, y: by };
    const plate = scene.add.graphics().fillStyle(hex('#ece0c6')).fillRect(x, boxY, colW, h)
      .lineStyle(1.5, hex(PALETTE.gilt)).strokeRect(x + 0.75, boxY + 0.75, colW - 1.5, h - 1.5)
      .fillStyle(hex(PALETTE.oxblood)).fillRect(x, boxY, px(3), h);
    const isAgain = goL === againL;
    stays.setY(boxY + h + px(14)); // under the check
    const under = (root.list.slice(from, end) as Phaser.GameObjects.Text[]).filter((o) => o.visible); // the old box is gone already
    const back = () => { box?.destroy(); box = undefined; stays.setVisible(false); under.forEach((o) => o.setVisible(true)); };
    box = add(scene.add.container(0, 0, [plate, q,
      button(scene, backAt.x, backAt.y, backL, back),
      button(scene, goAt.x, goAt.y, goL, go, { kind: 'primary' })]));
    stays.setVisible(isAgain);
    under.forEach((o) => o.setVisible(false));
  }
}
