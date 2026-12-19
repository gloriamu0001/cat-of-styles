import * as Phaser from 'phaser';
import type { GameState, PublicContent } from '../../shared/content.ts';
import { paginate } from '../../shared/text.ts';
import { drawPlaceholder, placeholder } from '../art/placeholder.ts';
import { has } from '../assets.ts';
import { drawDocument } from '../art/documents.ts';
import type { Hand } from '../art/hands.ts';
import { cardContent } from '../cueRun.ts';
import { fontFor, getLanguage, t } from '../i18n.ts';
import { goOnWords } from '../platform.ts';
import { BELOW_BAR } from '../panels/layout.ts';
import { cardBullets, quotesInFull, readLabel, type Run } from '../panels/notebookModel.ts';
import { clickBeside } from './beside.ts';
import { button } from './Button.ts';
import { load } from './CuePlayer.ts';
import { scrim } from './Scrim.ts';
import { scroller } from './Scroll.ts';
import { subtitleInside, subtitleTop } from './Subtitle.ts';
import { CAPTION_FONT, K, UI, PALETTE, px, TEXT, TITLE_SERIF } from './styles.ts';
import { openWindow } from './Window.ts';

const hex = (s: string) => parseInt(s.slice(1), 16);
const W = 1400;
const PAD = 70;

/** A cream card in the middle of the screen. Long text pages with a "more" prompt (Enter or click); Esc or a click beside it closes it. */
export class Card {
  scene: Phaser.Scene;
  constructor(scene: Phaser.Scene) { this.scene = scene; }

  /** Shows the card and resolves when the players leave its last page. */
  show(title: string, text: string): Promise<void> {
    // shortcut: *italic* and **bold** marks are dropped, because a Phaser text has one style; draw them when a card needs it.
    const pages = paginate(t(text).replace(/\*/g, ''));
    const s = this.scene;
    const font = fontFor(getLanguage());
    const dim = scrim(s).setDepth(10); // under the card
    const titleText = s.add.text(0, 0, t(title), {
      fontFamily: TITLE_SERIF, fontSize: TEXT.title, color: PALETTE.carpet, align: 'center', wordWrap: { width: W - 2 * PAD, useAdvancedWrap: true },
    }).setOrigin(0.5, 0);
    const body = s.add.text(0, 0, '', {
      fontFamily: font, fontSize: UI.text, color: PALETTE.wallDark, lineSpacing: 12, wordWrap: { width: W - 2 * PAD, useAdvancedWrap: true },
    }).setOrigin(0.5, 0);
    const prompt = s.add.text(0, 0, '', { ...CAPTION_FONT, fontFamily: font, fontSize: UI.text, color: PALETTE.carpet }).setOrigin(0.5, 0);
    const plate = s.add.rectangle(0, 0, W, 100, hex(PALETTE.ivory)).setStrokeStyle(4, hex(PALETTE.gilt)).setOrigin(0.5, 0);
    const card = s.add.container(960, 0, [plate, titleText, body, prompt]).setDepth(10);
    plate.setInteractive({ useHandCursor: true });

    let page = 0;
    const draw = () => {
      body.setText(pages[page] ?? '');
      const last = page >= pages.length - 1;
      prompt.setText(last ? goOnWords() : `${t('more')}  (${page + 1} / ${pages.length})`);
      titleText.setY(PAD);
      body.setY(titleText.y + titleText.height + 40);
      prompt.setY(body.y + body.height + 40);
      const h = prompt.y + prompt.height + PAD;
      plate.setSize(W, h);
      plate.input?.hitArea.setTo(0, 0, W, h);
      card.setY(Math.max(BELOW_BAR, (1080 - h) / 2)); // below the menu bar
      // Never off-screen: a card taller than the room under the bar shrinks to fit.
      card.setScale(Math.min(1, (1060 - BELOW_BAR) / h));
    };
    draw();

    return new Promise((resolve) => {
      let over = false;
      // Also on scene shutdown, so a caller waiting on the card (the game clock's queue) never hangs.
      const done = () => {
        if (over) return;
        over = true;
        s.input.keyboard?.off('keydown-ENTER', key);
        s.input.keyboard?.off('keydown-ESC', done);
        s.events.off(Phaser.Scenes.Events.SHUTDOWN, done);
        forget();
        dim.destroy();
        card.destroy();
        resolve();
      };
      const next = () => { if (++page < pages.length) draw(); else done(); };
      // A held Enter that skipped the cue list before repeats its keydown; only a fresh press turns the page.
      const key = (e: KeyboardEvent) => { if (!e.repeat) next(); };
      s.input.keyboard?.on('keydown-ENTER', key);
      s.input.keyboard?.on('keydown-ESC', done);
      plate.on('pointerup', next);
      const forget = clickBeside(s.input, dim, done);
      s.events.once(Phaser.Scenes.Events.SHUTDOWN, done);
    });
  }
}

/** Key words in evidence text (stage 5c rule 5): bold oxblood, weight 700. */
const KEY = '#8e2a2f';
const MUTED = '#5c4d40', TAN = '#e8dbbe';

const UNITS = /[\u3000-\u9fff\uff00-\uffef]|[^\s\u3000-\u9fff\uff00-\uffef]+|\s+/g; // a CJK character, a word, a space
let measurer: CanvasRenderingContext2D | undefined;
/**
 * Bullets of runs as text, wrapped to `width` from (x, y): a gilt bullet in the margin, **key words** bold in oxblood
 * (board 08, rule 5). `look` gives the small size, another colour, and no bullet (the Smells line). Returns the objects and the height they take.
 */
export function bulletText(scene: Phaser.Scene, bullets: Run[][], x: number, y: number, width: number,
  look: { small?: boolean; color?: string; bullet?: boolean } = {}): { parts: Phaser.GameObjects.Text[]; height: number } {
  const phone = K > 1, size = look.small ? px(15) : phone ? UI.text : px(21); // board 08: bigger than the old 18
  const font = fontFor(getLanguage()), indent = look.bullet === false ? 0 : Math.round(size * 1.1), lh = Math.round(size * 1.45), gap = Math.round(size * 0.5);
  measurer ??= document.createElement('canvas').getContext('2d')!;
  const m = measurer, wide = (u: string, bold: boolean) => { m.font = `${bold ? 'bold ' : ''}${size}px ${font}`; return m.measureText(u).width; };
  const parts: Phaser.GameObjects.Text[] = [];
  const put = (px0: number, py: number, text: string, bold: boolean) => parts.push(scene.add.text(px0, py, text,
    { fontFamily: font, fontSize: look.small ? px(15) : phone ? UI.text : px(21), color: bold ? KEY : look.color ?? PALETTE.ink, ...(bold ? { fontStyle: 'bold' } : {}) }));
  let top = y;
  for (const b of bullets) {
    if (indent) parts.push(scene.add.text(x, top, '•', { fontFamily: font, fontSize: phone ? UI.text : px(21), color: PALETTE.gilt }));
    const lines: { text: string; bold: boolean; x: number }[][] = [[]];
    let at = 0;
    for (const r of b) for (const u of r.text.match(UNITS) ?? []) {
      const space = /^\s+$/.test(u), w = wide(u, r.bold);
      if (space && at === 0) continue;
      if (!space && at > 0 && at + w > width - indent && !/^[。，、；：？！”’」』）]/.test(u)) { lines.push([]); at = 0; } // no line starts with a stop
      if (space && at + w > width - indent) continue;
      const line = lines.at(-1)!, last = line.at(-1);
      if (last && last.bold === r.bold) last.text += u; else line.push({ text: u, bold: r.bold, x: at });
      at += w;
    }
    for (const [k, line] of lines.entries()) for (const seg of line) put(x + indent + seg.x, top + k * lh, seg.text.replace(/\s+$/, ''), seg.bold);
    top += lines.length * lh + gap;
  }
  return { parts, height: Math.max(0, top - y - gap) };
}

/**
 * The evidence card (step 2.4; board 08), one card wherever it opens (a find, the room, the notebook: rule 6), in the
 * shared window: the close-up framed on the left, with a "Read the …" button under it for an item with a document, which
 * lays the paper over the card; on the right where it was found, its name and smells, then its text in bullets with
 * its key words bold in oxblood, scrolling (ui/Scroll.ts). Only the card's own text: on a find the cat's line plays as a
 * subtitle over it (`entry()`, decision D7), and with `subtitle` the text column ends above that subtitle. ×, Esc or a
 * click beside the card closes it at any time. Resolves once, when the card closes or the scene shuts down.
 */
export function evidenceCard(scene: Phaser.Scene, pub: PublicContent, state: GameState, id: string, opts: { subtitle?: boolean } = {}): Promise<void> {
  const c = cardContent(pub, state, id);
  const font = fontFor(getLanguage());
  let closed = () => {};
  const dev = import.meta.env.DEV ? (globalThis as { __cat?: Record<string, unknown> }).__cat : undefined; // tests/e2e/notebook.ts reads it
  let reading = false; // the paper is open over the card: Esc is its own
  const win = openWindow(scene, { depth: 35, phoneH: 342, canClose: () => !reading, onClose: () => { if (dev) delete dev.card; subtitleInside(); closed(); } });
  if (dev) dev.card = t(c.title);
  const P = win.paper, add = (...o: Phaser.GameObjects.GameObject[]) => { win.root.add(o); };
  const text = (x: number, y: number, s: string, color: string, extra: Phaser.Types.GameObjects.Text.TextStyle) =>
    scene.add.text(x, y, s, { fontFamily: font, color, ...extra });

  // The picture's column: the close-up at its own 16:9 in a tan frame with gilt lines, the paper button under it.
  const phone = K > 1;
  const paper = c.paper && !quotesInFull(c.text, c.paper.text) ? c.paper : undefined; // rule 6: no button when the card already quotes it
  const fx = P.x + px(26), fw = Math.round(P.w * (phone ? 0.3 : 0.45)), inset = px(16), under = paper ? px(20) + px(46) : 0;
  const picW = fw - 2 * inset, picH = Math.round((picW * 9) / 16), fh = picH + 2 * inset;
  const rx = fx + fw + px(38), rw = P.x + P.w - px(40) - rx, bottom = P.y + P.h - px(28);

  // The picture and its button in the middle of the paper's height.
  // With the cat's subtitle, it sits inside the paper, clear of its lower frame, and both columns end above it.
  // Review fix S11: on a desktop the cat's line sits in the picture's column, under the close-up, so the text has the
  // card's whole height; on a phone it keeps the bottom band, without its empty name row, and the text ends above it.
  const inColumn = !!opts.subtitle && !phone;
  if (opts.subtitle) {
    subtitleInside(P.y + P.h - px(phone ? 14 : 22), inColumn ? { left: fx + px(36), width: fw - px(36) } : undefined);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => subtitleInside());
  }
  const subTop = opts.subtitle ? subtitleTop(scene) - px(16) : undefined;
  const room = (subTop ?? P.y + P.h) - P.y;
  const fy = Math.round(P.y + (inColumn ? px(26) : Math.max(px(26), (room - fh - under) / 2)));
  const frame = scene.add.graphics().fillStyle(hex(TAN)).fillRect(fx, fy, fw, fh).lineStyle(2, hex(PALETTE.gilt)).strokeRect(fx + 1, fy + 1, fw - 2, fh - 2)
    .lineStyle(1, hex(PALETTE.gilt), 0.5).strokeRect(fx + px(8), fy + px(8), fw - 2 * px(8), fh - 2 * px(8));
  add(frame);
  const mid = { x: fx + fw / 2, y: fy + fh / 2 };
  if (has(c.image)) void load(scene, c.image).then(() => {
    if (!win.root.active) return;
    const img = scene.add.image(mid.x, mid.y, c.image);
    win.root.addAt(img.setScale(Math.min(picW / img.width, picH / img.height)), win.root.getIndex(frame) + 1);
  });
  else add(...drawPlaceholder(scene, fx + inset, mid.y - (picW * 9) / 32, placeholder(picW, (picW * 9) / 16, t(c.title))));
  if (paper) {
    add(button(scene, fx + fw / 2, fy + fh + px(20) + px(23), readLabel(id), () => {
      if (reading) return;
      reading = true;
      void readPaper(scene, paper.hand, paper.text).then(() => { reading = false; });
    }));
  }

  // The right column: where it was found, the name, its smells, then the text in bullets, scrolling.
  const area = pub.areas.find((a) => a.id === pub.evidence.find((e) => e.id === id)?.area);
  let y = P.y + px(30);
  if (area) {
    const where = text(rx, y, t(area.name), MUTED, { fontSize: px(15), wordWrap: { width: rw, useAdvancedWrap: true } });
    add(where);
    y += where.height + px(4);
  }
  const title = text(rx, y, t(c.title), PALETTE.ink, { fontFamily: TITLE_SERIF, fontSize: phone ? UI.title : px(38), wordWrap: { width: rw, useAdvancedWrap: true } });
  add(title);
  y += title.height + px(10);
  if (c.smells.length) {
    // The smells are key words too (rule 5): bold oxblood in the muted line.
    const [before, after = ''] = t('Smells: {smells}').split('{smells}');
    const runs = [{ text: before, bold: false }, ...c.smells.flatMap((s, k) => [...(k ? [{ text: ', ', bold: false }] : []), { text: t(s), bold: true }]), { text: after, bold: false }];
    const smell = bulletText(scene, [runs.filter((x) => x.text)], rx, y, rw, { small: true, color: MUTED, bullet: false });
    add(...smell.parts);
    y += smell.height + px(10);
  }
  y += px(8);
  const end = subTop !== undefined && !inColumn ? Math.min(bottom, subTop) : bottom; // the cat's subtitle covers no text
  const view = { x: rx, y, w: rw, h: Math.max(0, end - y) };
  const sc = scroller(scene, win.root, view);
  const body = bulletText(scene, cardBullets(t(c.text)), rx, y, rw - px(16));
  sc.content.add(body.parts);
  sc.size(body.height);

  return new Promise((resolve) => { closed = resolve; });
}

/** The document itself, typeset in its writer's hand, over the card, a page at a time (its own --- breaks and 70 words). */
async function readPaper(scene: Phaser.Scene, hand: Hand, text: string): Promise<void> {
  const pages = paginate(t(text)); // translated first: its own --- breaks split it
  for (const [i, page] of pages.entries()) {
    if (!(await documentPage(scene, hand, page, i < pages.length - 1 ? `${t('more')}  (${i + 1} / ${pages.length})` : ''))) return; // no way-on tag (Gloria, stage 5c)
  }
}

/** One page of the document, until Enter or a click (true), or Esc or shutdown (false: the paper closes). */
function documentPage(scene: Phaser.Scene, hand: Hand, text: string, prompt: string): Promise<boolean> {
  let end = (_on: boolean) => undefined as void; // set below, once the promise exists
  const shade = scrim(scene, () => end(true)).setDepth(40);
  const doc = drawDocument(scene, { hand, text }).setDepth(41);
  const b = doc.getBounds();
  doc.setScale(Math.min(1, 900 / b.height)).setPosition(960, 500);
  // Under the document (at most y 950), so it does not cover it.
  const go = scene.add.text(960, 1048, prompt, { fontFamily: fontFor(getLanguage()), fontStyle: 'italic', fontSize: UI.text, color: PALETTE.cream })
    .setOrigin(0.5).setDepth(41);
  return new Promise((resolve) => {
    end = (on: boolean) => {
      scene.input.keyboard?.off('keydown-ENTER', key);
      scene.input.keyboard?.off('keydown-ESC', esc);
      scene.events.off(Phaser.Scenes.Events.SHUTDOWN, shutdown);
      [shade, doc, go].forEach((o) => o.destroy());
      resolve(on);
    };
    const key = (e: KeyboardEvent) => { if (!e.repeat) end(true); }; // a held Enter must not turn the next page too
    const esc = () => end(false);
    const shutdown = () => end(false);
    scene.input.keyboard?.on('keydown-ENTER', key);
    scene.input.keyboard?.on('keydown-ESC', esc);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, shutdown); // resolve on shutdown, so nobody waits for ever
  });
}
