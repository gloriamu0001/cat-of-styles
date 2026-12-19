// Solve (step 4.1, look of step 5.9; boards Case and Verdict): Make your case (who, how, why, one at a time), then
// Poirot's Verdict in the same window, then the reveal.
import * as Phaser from 'phaser';
import type { PublicContent } from '../../shared/content.ts';
import { grade, PARTS, verdictLines, verdictVoices, type Grade, type Part, type Verdict } from '../../shared/reveal.ts';
import { accuse, getState, loadReveal } from '../api.ts';
import { has, url } from '../assets.ts';
import { voice, type Playing } from '../audio.ts';
import { fontFor, getLanguage, t } from '../i18n.ts';
import { faceFile } from '../panels/face.ts';
import { button, type Button } from '../ui/Button.ts';
import { focusable } from '../ui/focus.ts';
import { portrait } from '../ui/Portrait.ts';
import { K, PALETTE, hex, px, TITLE_SERIF, UI } from '../ui/styles.ts';
import { openWindow, phoneHeight, WINDOW, type GameWindow } from '../ui/Window.ts';
import caseData from '../../../content/public/case.json';

interface Question { id: Part; text: string; people?: string[]; options?: { id: string; text: string }[] }
/** The questions and options (content/public/case.json); the answer key is not in the game bundle. */
export const CASE = caseData as { intro: string; greeting: string; questions: Question[] };

const MUTED = '#5a4a3e'; // small labels on the paper
const label = (p: Part) => (p === 'who' ? t('Who') : p === 'how' ? t('How') : t('Why'));
/** The Verdict's marks: words, and the pill's fill and text colours. */
const MARK: Record<Grade, () => { text: string; fill: string; color: string }> = {
  right: () => ({ text: `✓ ${t('Right')}`, fill: '#dfe7df', color: PALETTE.green }),
  half: () => ({ text: t('Half right'), fill: '#f0deaa', color: '#6e5418' }),
  wrong: () => ({ text: t('Not quite'), fill: '#f1dcdc', color: PALETTE.clash }),
};

/** Stops every scene but the menu bar and plays the reveal (it loads reveal.json itself). */
/** `from`: the line to go on from (a reveal a reload cut short, prefs.ts); a new reveal starts at its first line. */
export function startReveal(game: Phaser.Game, from = 0) {
  for (const s of game.scene.getScenes(false)) {
    const key = s.sys.settings.key;
    if (key !== 'Hud' && (s.sys.isActive() || s.sys.isPaused())) game.scene.stop(key);
  }
  game.scene.start('Reveal', { from });
}

/** Solve in the menu bar: once the night is decided, straight to the reveal; else the Make your case window over `from`, paused. */
export async function openCase(from: Phaser.Scene) {
  const { state } = await getState();
  if (state.accusation.ending) return startReveal(from.game);
  from.scene.pause();
  from.scene.launch('Case', { from: from.sys.settings.key });
}

/** Rule A7, phone window heights in CSS px: centred, 18 to 30 px clear above and below. */
export const PHONE_H = { case: 338, settings: 247, verdict: 270 }; // Settings: fitted to its rows (stage 5d)
/** The phone Verdict's gap between the window and "Hear the whole story" under it (F15), in CSS px. */
const UNDER = 6;

type Put = <T extends Phaser.GameObjects.GameObject>(o: T) => T;

/** A phone's band buttons at 85 %: the label stays at the 12 px minimum, the touch area at 44 px (board Who: smaller phone buttons). */
function small(b: Button): Button {
  if (K === 1) return b;
  const s = 0.85, hit = b.list.find((o): o is Phaser.GameObjects.Zone => o instanceof Phaser.GameObjects.Zone)!;
  hit.setSize(hit.width, UI.touch / s);
  return b.setScale(s);
}

export class Case extends Phaser.Scene {
  private from = 'Room';
  private step = 0;
  private who: string[] = [];
  private picks: { how?: string; why?: string } = {};
  private marks?: { grades: Record<Part, Grade>; lines: Verdict['lines'] };
  private note?: string;
  private busy = false;
  /** A phone's Verdict that left out Poirot's greeting, for its rows to fit. */
  private short = false;
  /** The window went (×, scrim, Esc) while Poirot was hearing the case. */
  private gone = false;
  private leaving = false;
  /** The Verdict is swapping its window for a shorter one: that close is not the player's. */
  private swapping = false;
  private win!: GameWindow;
  private layer!: Phaser.GameObjects.Container;
  /** Repaints the picked state of the current step without rebuilding it, so keyboard focus stays where it is. */
  private refresh: (() => void)[] = [];
  /** Poirot's voice now, the reveal's file list (for the Verdict lines), and a count that cuts off an older run of lines. */
  private playing?: Playing;
  private files: string[] = [];
  private run = 0;

  constructor() { super('Case'); }

  init(data: { from?: string }) {
    Object.assign(this, { from: data.from ?? 'Room', step: 0, who: [], picks: {}, marks: undefined, note: undefined, busy: false, gone: false, leaving: false, short: false });
  }

  private get pub() { return this.registry.get('content') as PublicContent; }
  private name(id: string) { return t(this.pub.characters.find((c) => c.id === id)!.name); }

  preload() {
    for (const f of new Set([faceFile('poirot'), ...CASE.questions[0].people!.map(faceFile)])) if (has(f) && !this.textures.exists(f)) this.load.image(f, url(f));
  }

  create() {
    this.win = openWindow(this, { phoneH: PHONE_H.case, onClose: () => this.closed() });
    this.layer = this.add.container();
    this.win.root.add(this.layer);
    this.draw();
    const pause = () => this.playing?.pause(), resume = () => this.playing?.resume(); // a panel over the window
    this.events.on(Phaser.Scenes.Events.PAUSE, pause).on(Phaser.Scenes.Events.RESUME, resume).once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.hush();
      this.events.off(Phaser.Scenes.Events.PAUSE, pause).off(Phaser.Scenes.Events.RESUME, resume);
    });
    void this.speak(['voices/case-intro.mp3'], has);
  }

  /** Plays `files` one after the other, each when the one before ends; a missing file is skipped. A newer call or hush() cuts it off. */
  private async speak(files: string[], exists: (f: string) => boolean) {
    const run = ++this.run;
    this.playing?.stop();
    for (const f of files) {
      const p = await voice(f, exists);
      if (run !== this.run) return p?.stop();
      this.playing = p;
      if (this.sys.isPaused()) p?.pause(); // loaded under an open panel
      await p?.ended;
      if (run !== this.run) return;
    }
  }

  private hush() {
    this.run++;
    this.playing?.stop();
    this.playing = undefined;
  }

  /** ×, the scrim or Esc. Before Poirot has the case: back to the night, as it was. After: on to the reveal. */
  private closed() {
    if (this.swapping || this.leaving || this.sys.settings.status === Phaser.Scenes.SHUTDOWN) return; // the scene is going anyway (a restart stops it)
    if (this.marks) return this.leave(() => startReveal(this.game));
    if (this.busy) { this.gone = true; return; } // next() or justTell() finishes the step
    this.leave(() => this.back());
  }

  private back() {
    this.hush();
    this.input.stopPropagation(); // the closing click must not reach the room below
    this.scene.stop();
    this.scene.resume(this.from);
  }

  private leave(go: () => void) {
    this.hush();
    this.leaving = true;
    go();
  }

  /** Draws the current step, or the Verdict; Settings calls it after a language switch. */
  draw(): void {
    if (this.gone || this.leaving) return;
    this.layer.removeAll(true);
    this.refresh = [];
    const put: Put = (o) => { this.layer.add(o); return o; };
    if (this.marks) return this.drawVerdict(put);
    // A phone (K > 1) has the desktop's layout without the subline; the options go two by two on both (F13/F14, stage 5d).
    const phone = K > 1;
    const P = this.win.paper, L = P.x + px(phone ? 20 : 30), W = P.w - 2 * (L - P.x);
    let y = P.y + px(phone ? 10 : 18);
    const head = put(this.text(L, y, t('Make your case'), { fontFamily: TITLE_SERIF, fontSize: phone ? px(20) : px(30) }));
    y += head.height + px(2);
    if (!phone) y += put(this.text(L, y, t('Answer three questions. Poirot will tell you how close you came, then the whole story.'), { fontSize: px(14), color: MUTED })).height;
    y += px(phone ? 4 : 14);
    CASE.questions.slice(0, this.step).forEach((q, i) => { // the earlier answers, above
      const head = put(this.text(L, y, `${i + 1}. ${label(q.id)}:`, { fontSize: phone ? px(17) : px(24), color: MUTED }));
      y += put(this.text(L + head.width + px(8), y, this.answer(q), { fontSize: phone ? px(17) : px(24), fontStyle: 'bold', wordWrap: { width: W - head.width - px(8), useAdvancedWrap: true } })).height + px(phone ? 3 : 8);
    });
    if (this.step) { put(this.add.rectangle(L, y, W, 1, hex(PALETTE.gilt), 0.6).setOrigin(0)); y += px(phone ? 6 : 12); }
    const q = CASE.questions[this.step];
    // Numbered, on one line (board Who): "1. Who did it? You can choose one name or more."
    y += put(this.text(L, y, `${this.step + 1}. ${t(q.text)}`, { fontSize: phone ? px(17) : px(24), wordWrap: { width: W, useAdvancedWrap: true } })).height + px(phone ? 6 : 12);
    const bar = this.bar(put);
    if (q.people) this.drawPeople(put, q.people, L, y, W, 4, bar - px(phone ? 4 : 10));
    else this.drawOptions(put, q, L, y, W, bar - px(10));
    for (const r of this.refresh) r();
  }

  /** The green band at the bottom: Poirot, his line (or what went wrong), "Just tell me", then Next or "Tell Poirot". Returns its top. */
  private bar(put: Put): number {
    const phone = K > 1, P = this.win.paper, h = px(phone ? 56 : 72), top = P.y + P.h - px(phone ? 6 : 10) - h, x0 = P.x + px(phone ? 6 : 10), w = P.w - 2 * (x0 - P.x);
    put(this.add.rectangle(x0, top, w, h, hex(PALETTE.green)).setOrigin(0).setStrokeStyle(1.5, hex(PALETTE.gilt)));
    const ow = px(phone ? 44 : 64), oh = px(phone ? 52 : 76);
    put(portrait(this, x0 + px(18) + ow / 2, top + h / 2, faceFile('poirot'), { w: ow, h: oh }));
    const q = CASE.questions[this.step];
    const ready = () => (q.people ? this.who.length > 0 : !!this.picks[q.id as 'how' | 'why']);
    const go = put(small(button(this, 0, top + h / 2, this.step < 2 ? t('Next') : t('Submit'), () => { if (ready()) void this.next(); }, { kind: 'primary' })));
    go.setX(x0 + w - px(16) - go.getBounds().width / 2);
    const tell = put(small(button(this, 0, top + h / 2, t('Just tell me'), () => void this.justTell())));
    tell.setX(go.x - go.getBounds().width / 2 - px(12) - tell.getBounds().width / 2);
    this.refresh.push(() => go.setEnabled(ready()));
    const left = x0 + px(18) + ow + px(20), right = tell.x - tell.getBounds().width / 2 - px(16);
    const say = this.note ?? t(CASE.intro);
    const line = put(this.text(left, top + h / 2, say, { fontSize: phone ? UI.text : px(17), color: PALETTE.paper, wordWrap: { width: right - left, useAdvancedWrap: true } }).setOrigin(0, 0.5));
    if (line.height > h - px(4)) line.setVisible(false); // a phone's band too narrow for his line (Dutch): only the buttons
    return top;
  }

  /** Text in the window, ink at the board's 15 px unless `style` says otherwise. */
  private text(x: number, y: number, s: string, style: Phaser.Types.GameObjects.Text.TextStyle = {}) {
    return this.add.text(x, y, s, { fontFamily: fontFor(getLanguage()), fontSize: px(15), color: PALETTE.ink, ...style });
  }

  /** A clickable area with a gilt focus ring (spec: Keyboard): Tab reaches it, Enter or Space acts. */
  private hit(put: Put, x: number, y: number, w: number, h: number, act: () => void) {
    const ring = put(this.add.graphics().lineStyle(3, hex(PALETTE.gilt)).strokeRoundedRect(x - 4, y - 4, w + 8, h + 8, 6).setVisible(false));
    const zone = put(this.add.zone(x, y, w, h).setOrigin(0).setInteractive({ useHandCursor: true }).on('pointerup', act));
    zone.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: zone, ring: (on) => ring.setVisible(on), act }));
  }

  /** The player's answer to `q`, as words. */
  private answer(q: Question): string {
    if (q.people) return this.who.map((id) => this.name(id)).join(', ');
    return t(q.options!.find((o) => o.id === this.picks[q.id as 'how' | 'why'])?.text ?? '');
  }

  /** Who: the portrait tiles, `per` to a row, the rows sharing the height down to `bottom` (F12); one name or more can be picked. */
  private drawPeople(put: Put, people: string[], x: number, y: number, w: number, per: number, bottom: number) {
    const phone = K > 1, tw = w / per, d = phone ? phoneHeight(66) : 170;
    const th = (bottom - y) / Math.ceil(people.length / per), body = d + px(8) + (phone ? phoneHeight(14) : 28) * 1.25; // a tile, and what it holds
    people.forEach((id, i) => {
      const cx = x + tw * (i % per + 0.5), top = y + th * Math.floor(i / per), cy = top + Math.max(px(4), (th - body) / 2) + d / 2;
      const ring = put(this.add.circle(cx, cy, d / 2 + px(3)).setStrokeStyle(px(3), hex(PALETTE.oxblood)));
      put(portrait(this, cx, cy, faceFile(id), { w: d }));
      const tick = put(this.add.circle(cx + d * 0.36, cy + d * 0.36, px(11), hex(PALETTE.oxblood)).setStrokeStyle(2, hex(PALETTE.ivory)));
      const v = put(this.text(tick.x, tick.y, '✓', { fontSize: px(14), color: PALETTE.ivory }).setOrigin(0.5));
      const name = put(this.text(cx, cy + d / 2 + px(8), this.name(id), { fontSize: phone ? phoneHeight(14) : 28, align: 'center', wordWrap: { width: tw - px(8), useAdvancedWrap: true } }).setOrigin(0.5, 0));
      this.refresh.push(() => {
        const on = this.who.includes(id);
        for (const o of [ring, tick, v]) o.setVisible(on);
        name.setColor(on ? PALETTE.oxblood : PALETTE.ink);
      });
      this.hit(put, cx - tw / 2 + px(4), top, tw - px(8), th - px(6), () => {
        this.who = this.who.includes(id) ? this.who.filter((p) => p !== id) : [...this.who, id];
        for (const r of this.refresh) r();
      });
    });
  }

  /** How or Why: four options two by two, one picked; each a box with a round mark, as on the board. */
  private drawOptions(put: Put, q: Question, x0: number, y0: number, width: number, bottom: number) {
    // A phone's boxes are a fifth smaller (board How): a smaller mark, less room round the text. A desktop's text is large (stage 5d).
    const cols = 2, part = q.id as 'how' | 'why', narrow = K > 1, gap = px(narrow ? 8 : 14), w = (width - gap * (cols - 1)) / cols;
    const mark = narrow ? px(17) : px(24), dotR = narrow ? px(7) : px(9), indent = narrow ? px(34) : px(46);
    const words = q.options!.map((o) => this.text(0, 0, t(o.text), { fontSize: narrow ? px(14) : px(21), lineSpacing: narrow ? 0 : px(3), wordWrap: { width: w - indent - px(16), useAdvancedWrap: true } }));
    const lines = Array.from({ length: Math.ceil(words.length / cols) }, (_, r) => Math.max(...words.slice(r * cols, r * cols + cols).map((o) => o.height)));
    // Rows breathe as on the board when there is room; on a small screen they close up to fit above the band.
    const pad = Math.min(narrow ? px(5) : px(12), Math.max(px(4), (bottom - y0 - lines.reduce((n, h) => n + h + gap, 0)) / lines.length / 2));
    q.options!.forEach((o, i) => {
      const r = Math.floor(i / cols), h = lines[r] + 2 * pad, x = x0 + (i % cols) * (w + gap);
      const top = y0 + lines.slice(0, r).reduce((n, l) => n + l + 2 * pad + gap, 0);
      const text = words[i].setPosition(x + indent, top + (h - words[i].height) / 2);
      const plate = put(this.add.graphics());
      const dot = put(this.add.graphics());
      put(text);
      this.refresh.push(() => {
        const on = this.picks[part] === o.id, cy = top + h / 2;
        plate.clear().fillStyle(hex(PALETTE.ivoryLight)).fillRoundedRect(x, top, w, h, 3)
          .lineStyle(on ? 3 : 1.5, hex(on ? PALETTE.oxblood : PALETTE.gilt)).strokeRoundedRect(x, top, w, h, 3);
        dot.clear().lineStyle(2, hex(on ? PALETTE.oxblood : MUTED)).strokeCircle(x + mark, cy, dotR);
        if (on) dot.fillStyle(hex(PALETTE.oxblood)).fillCircle(x + mark, cy, dotR / 2);
      });
      this.hit(put, x, top, w, h, () => { this.picks[part] = o.id; for (const f of this.refresh) f(); });
    });
  }

  /** Next question; after the last, Poirot hears the case: the reveal file loads only now, and holds the key. */
  private async next() {
    if (this.step < 2) { this.step++; return this.draw(); }
    if (this.busy) return;
    this.busy = true;
    const verdict = await this.verdict();
    if (!verdict) return;
    const accusation = { who: this.who, how: this.picks.how, why: this.picks.why, ending: 'reveal' };
    await accuse(accusation); // one try per night
    const grades = grade(verdict.key, accusation);
    this.marks = { grades, lines: verdictLines(verdict, accusation) };
    this.busy = false;
    if (this.gone) return this.leave(() => startReveal(this.game));
    this.draw();
    // His greeting (unless a phone left its words out), then each row's line in order: who, how, why.
    const ids = verdictVoices(verdict, accusation, grades);
    void this.speak([...(this.short ? [] : ['voices/case-greeting.mp3']), ...PARTS.map((p) => `reveal/${ids[p]}.mp3`)], (f) => has(f) || this.files.includes(f));
  }

  /** The Verdict from the reveal file, loaded before anything is saved: offline, the window says so and the night goes on. */
  private async verdict() {
    const script = await loadReveal().catch(() => undefined);
    if (this.sys.settings.status >= Phaser.Scenes.SHUTDOWN) return; // a panel may pause the scene meanwhile; only a closed scene gives up
    if (script?.verdict) { this.files = script.files; return script.verdict; }
    this.busy = false;
    if (this.gone) return this.leave(() => this.back());
    this.note = t('The reveal could not load. Check the connection and try again.');
    this.draw();
  }

  private async justTell() {
    if (this.busy) return;
    this.busy = true;
    if (!(await this.verdict())) return;
    await accuse({ ending: 'reveal' });
    this.leave(() => startReveal(this.game));
  }

  /**
   * Swaps the window for one `h` tall, centred, without going on to the reveal (the Verdict fits its window to its rows).
   * `up` raises the frame and paper by that much, so a button under the window is centred with it (the phone Verdict).
   */
  private resize(h: number, up = 0) {
    this.swapping = true;
    this.win.close();
    this.swapping = false;
    this.win = openWindow(this, { h, y: Math.round((1080 - h) / 2) - up, onClose: () => this.closed() });
    this.layer = this.add.container();
    this.win.root.add(this.layer);
  }

  /**
   * Poirot's panel on the left; on the right one row each for Who, How and Why: the answer, Right, Half right or Not quite,
   * and his line in bold green. The window shrinks to its rows. A phone (F15) shows the same in bands, all its text at one
   * 12.5 px reading size, each mark under its row's name so the answers keep the width, and "Hear the whole story"
   * centred under the window, in a window 270 CSS px tall (rule A7).
   */
  private drawVerdict(put: Put): void {
    const { grades, lines } = this.marks!;
    const phone = K > 1, P = this.win.paper, side = phone ? Math.round(P.w * 0.2) : px(300), F = px(10);
    put(this.add.rectangle(P.x, P.y, side, P.h, hex(PALETTE.green)).setOrigin(0));
    put(this.add.rectangle(P.x + side, P.y, 2, P.h, hex(PALETTE.gilt)).setOrigin(0));
    const ow = phone ? Math.round(side * 0.6) : px(170), oh = Math.round((ow * 200) / 170), pad = px(phone ? 12 : 36);
    put(portrait(this, P.x + side / 2, P.y + px(phone ? 16 : 40) + oh / 2, faceFile('poirot'), { w: ow, h: oh }));
    let left = P.y + px(phone ? 16 : 40) + oh;
    if (!this.short) {
      left += px(phone ? 12 : 36) + put(this.text(P.x + pad, left + px(phone ? 12 : 36), t(CASE.greeting), {
        fontSize: phone ? phoneHeight(12.5) : px(17), color: PALETTE.paper, lineSpacing: px(phone ? 2 : 6), wordWrap: { width: side - 2 * pad, useAdvancedWrap: true },
      })).height;
    }

    const pills = CASE.questions.map((q) => {
      const m = MARK[grades[q.id]]();
      const words = this.text(0, 0, m.text, { fontSize: phone ? phoneHeight(12.5) : px(14), fontStyle: 'bold', color: m.color }).setOrigin(0.5);
      return { m, words, w: words.width + px(phone ? 14 : 24), h: words.height + px(phone ? 4 : 8) };
    });
    const labels = CASE.questions.map((q) => this.text(0, 0, label(q.id), { fontFamily: TITLE_SERIF, fontSize: phone ? phoneHeight(12.5) : px(24) }));
    const widest = Math.max(...labels.map((o) => o.width), ...(phone ? pills.map((p) => p.w) : [])) + px(12);
    labels.forEach((o) => o.destroy());
    const L = P.x + side + px(phone ? 16 : 36), R = P.x + P.w - px(phone ? 16 : 34), col = L + Math.max(widest, phone ? 0 : Math.min(px(148), Math.round((R - L) * 0.16)));
    let y = P.y + px(phone ? 10 : 30);
    y += put(this.text(L, y, t('Poirot weighs your case'), { fontFamily: TITLE_SERIF, fontSize: phone ? phoneHeight(12.5) : px(28) })).height + px(phone ? 6 : 20);
    const starts: number[] = [], rules: Phaser.GameObjects.Rectangle[] = []; // where each row's objects begin, the rules between rows
    CASE.questions.forEach((q, i) => {
      starts.push(this.layer.list.length);
      const { m, words, w: pw, h: ph } = pills[i];
      const name = put(this.text(L, y - px(phone ? 0 : 2), label(q.id), { fontFamily: TITLE_SERIF, fontSize: phone ? phoneHeight(12.5) : px(24) }));
      const px0 = phone ? L : R - pw, py0 = phone ? name.y + name.height + px(2) : y;
      put(this.add.graphics().fillStyle(hex(m.fill)).fillRoundedRect(px0, py0, pw, ph, ph / 2));
      put(words.setPosition(px0 + pw / 2, py0 + ph / 2));
      const room = phone ? R - col : R - pw - px(20) - col;
      let line: number;
      if (q.people) { // a small portrait before each name, wrapping before the row's end
        const d = px(phone ? 22 : 30);
        let x = col, top = y;
        for (const id of this.who) {
          const n = this.text(0, top + Math.max(ph, d) / 2, this.name(id), { fontSize: phone ? phoneHeight(12.5) : px(16), fontStyle: 'bold' }).setOrigin(0, 0.5);
          if (x > col && x + d + px(8) + n.width > col + room) { x = col; top += Math.max(ph, d) + px(6); n.setY(top + Math.max(ph, d) / 2); }
          put(portrait(this, x + d / 2, top + Math.max(ph, d) / 2, faceFile(id), { w: d }));
          put(n.setX(x + d + px(8)));
          x = n.x + n.width + px(18);
        }
        line = top + Math.max(ph, d) + px(phone ? 2 : 6);
      } else {
        line = y + px(2) + put(this.text(col, y + px(2), this.answer(q), { fontSize: phone ? phoneHeight(12.5) : px(16), fontStyle: 'bold', wordWrap: { width: room, useAdvancedWrap: true } })).height + px(phone ? 2 : 6);
      }
      line += put(this.text(col, line, t(lines[q.id][grades[q.id]]), { fontSize: phone ? phoneHeight(12.5) : px(16), fontStyle: 'bold', color: PALETTE.green, lineSpacing: px(phone ? 1 : 4), wordWrap: { width: room, useAdvancedWrap: true } })).height;
      y = Math.max(line, phone ? py0 + ph : 0) + px(phone ? 6 : 18);
      if (phone && i === CASE.questions.length - 1) return; // a phone's rules only between rows
      rules.push(put(this.add.rectangle(L, y, R - L, 1, hex(PALETTE.gilt), 0.6).setOrigin(0)));
      y += px(phone ? 6 : 20);
    });
    const go = put(button(this, 0, 0, t('Hear the whole story'), () => this.leave(() => startReveal(this.game)), { kind: 'primary' }));
    const bh = go.getBounds().height;
    if (phone) { // under the window's brown border, centred (F15); the window keeps its 270 px and goes up to make room
      const h = phoneHeight(PHONE_H.verdict), up = Math.round((phoneHeight(UNDER) + bh) / 2);
      if (Math.abs(h - (P.h + 2 * F)) > 2) { this.resize(h, up); return this.draw(); }
      if (left > P.y + P.h && !this.short) { this.short = true; return this.draw(); } // his greeting does not fit beside the rows
      // Stage 5d: the paper left under the rows goes above each row in equal parts (half a part under the last); each rule
      // stays midway between two rows.
      const end = this.layer.list.length, g = Math.max(0, (P.y + P.h - px(4) - y) / (starts.length + 0.5));
      starts.forEach((from, i) => {
        for (const o of this.layer.list.slice(from, starts[i + 1] ?? end) as unknown as { y: number }[]) o.y += (i + 1) * g;
        if (rules[i]) rules[i].y += g / 2; // the rule moved with its row; on to the middle of the wider gap below it
      });
      go.setPosition(P.x + P.w / 2, P.y + P.h + F + phoneHeight(UNDER) + bh / 2);
      return;
    }
    go.setPosition(R - go.getBounds().width / 2, y + px(8) + bh / 2);
    put(this.text(L, go.y, t('No score, and nothing to lose. The whole story comes next.'), { // a phone leaves this line out (board Verdict)
      fontSize: px(14), color: MUTED, wordWrap: { width: go.x - go.getBounds().width / 2 - px(20) - L, useAdvancedWrap: true },
    }).setOrigin(0, 0.5));
    // Less empty paper under the rows (board Verdict): the window fits the taller of the panel and the rows.
    const need = Math.ceil(Math.max(left, go.y + bh / 2) + px(30) - P.y + 2 * F);
    if (need > WINDOW.h && !this.short) { this.short = true; return this.draw(); } // too tall even for the whole page: without his greeting
    const h = Math.min(WINDOW.h, need);
    if (Math.abs(h - (P.h + 2 * F)) > 2) { this.resize(h); return this.draw(); }
  }
}
