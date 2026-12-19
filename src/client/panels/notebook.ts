import * as Phaser from 'phaser';
import type { GameState, PublicContent } from '../../shared/content.ts';
import { characterArea } from '../../shared/engine.ts';
import { lineCues, sceneCues, segments } from '../../shared/cues.ts';
import { entryName } from '../../shared/text.ts';
import { timeline } from '../../shared/timeline.ts';
import { fontFor, getLanguage, labelWrap, t } from '../i18n.ts';
import { openTalk } from '../room/people.ts';
import { closePanel, openPanel, type Panel } from '../scenes/Panel.ts';
import { SUSPECTS } from '../../shared/tree.ts';
import { button } from '../ui/Button.ts';
import { evidenceCard } from '../ui/Card.ts';
import { playCues } from '../ui/CuePlayer.ts';
import { focusable } from '../ui/focus.ts';
import { paint } from '../ui/paint.ts';
import { scroller, type Scroller } from '../ui/Scroll.ts';
import { phoneHeight } from '../ui/Window.ts';
import { portrait } from '../ui/Portrait.ts';
import { hex, K, PALETTE, px, RADIUS, TITLE_SERIF, UI } from '../ui/styles.ts';
import { faceFile } from './face.ts';
import { heardBy, met, notebookSlots } from './model.ts';
import { conversationRows, foundFirst } from './notebookModel.ts';
import { smellsBy } from '../roomScreen.ts';
import { whoCard } from './suspects.ts';

// Board colours that are not tokens: the darker paper behind the tabs, the back tabs, quiet text, a row's rule.
const TAN = '#e8dbbe', TAB_BACK: Record<string, string> = { evidence: '#dccca9', conversations: '#e0d1b0', timeline: '#dccca9' };
const QUIET = '#4a3e34', MUTED = '#5c4d40', RULE = 0x4a2419;
type CardId = 'evidence' | 'conversations' | 'timeline';
const CARDS: CardId[] = ['evidence', 'conversations', 'timeline'];
// A phone's larger text gets fewer columns, no intro line, text at the minimum, lower tabs and evidence names in two lines at most.
const PHONE = K > 1;
const GAP = PHONE ? px(6) : px(16), FOOT = PHONE ? px(6) : px(14);
const PER = PHONE ? { tiles: 4 } : { tiles: 5 }; // evidence tiles a row
/** Conversations and Timeline rows (stage 5c rule 8): 22 px above and below each item (11 CSS px on a phone), 1.5 line spacing. */
const ROW_PAD = PHONE ? phoneHeight(11) : 22;
const lines15 = (size: number) => ({ lineSpacing: Math.round(size * 0.3) }); // a line is about 1.2 of its size: 0.3 more makes 1.5

/** The card and person ('' for everyone) last chosen, kept while the game runs. */
const view = { card: 'evidence' as CardId, person: '' };

/**
 * The Notebook (step 5.7; boards Notebook, NotebookEvidence) in the shared window: three cards as tabs. Evidence, a 5 by 4
 * grid of the core items, found ones first in finding order (a click opens the card again), the newest framed in oxblood
 * with a New tag. Conversations, a row per person met with the topics heard; a click opens their page of lines (and from a
 * room, a click on their portrait there talks to them), with their Who's who card on the right. Timeline, a row per event
 * with its sources and statements (src/shared/timeline.ts). A card longer than the sheet scrolls (Gloria's rule 1: scroll,
 * never pages). `arg`, a person's id, opens their page.
 */
export function draw(scene: Phaser.Scene, pub: PublicContent, state: GameState, arg?: string): void {
  const panel = scene as Panel;
  const font = fontFor(getLanguage());
  // Each call names its own font size in board pixels, so tests/sizes.test.ts can read it.
  const style = (size: Phaser.Types.GameObjects.Text.TextStyle, color: string, width?: number, extra: Phaser.Types.GameObjects.Text.TextStyle = {}): Phaser.Types.GameObjects.Text.TextStyle =>
    ({ fontFamily: font, ...size, color, ...(width ? { wordWrap: { width, useAdvancedWrap: true } } : {}), ...extra });
  const free = () => !panel.busy;

  const dev = import.meta.env.DEV ? (globalThis as { __cat?: Record<string, unknown> }).__cat : undefined; // tests/e2e/notebook.ts reads it
  if (dev) scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { delete dev.notebook; });
  const win = panel.win, P = win.paper, titleText = win.title;
  if (PHONE) titleText?.setFontSize(UI.title); // the window's 32 board px leaves the tabs no room on a phone
  win.root.addAt(scene.add.rectangle(P.x, P.y, P.w, P.h, hex(TAN)).setOrigin(0), 2); // over the frame's paper, under the title

  /** Runs a card or a cue list over the notebook: meanwhile the notebook takes no clicks, and Esc is the card's (the window waits for `busy`). */
  const busyWhile = async (run: () => Promise<void>) => {
    if (!free()) return;
    panel.busy = true;
    try { await run(); } finally { panel.busy = false; }
  };
  if (arg) Object.assign(view, { card: 'conversations', person: arg });

  let sc: Scroller | undefined; // the card's rows scroll: a row's click ends no drag and counts only inside the box
  /** A click target with a gilt ring on hover and keyboard focus, added to `to`. */
  const clickable = (to: Phaser.GameObjects.Container, x: number, y: number, w: number, h: number, act: () => void) => {
    const ring = scene.add.graphics().lineStyle(3, hex(PALETTE.gilt)).strokeRoundedRect(x - 4, y - 4, w + 8, h + 8, RADIUS.button).setVisible(false);
    const zone = scene.add.zone(x, y, w, h).setOrigin(0).setInteractive({ useHandCursor: true });
    let over = false, focused = false;
    const show = () => ring.setVisible(over || focused);
    zone.on('pointerover', () => { over = true; show(); }).on('pointerout', () => { over = false; show(); })
      .on('pointerup', (p: Phaser.Input.Pointer) => { const rows = to !== layer ? sc : undefined; if (!rows || (!rows.dragged() && rows.inView(p))) act(); });
    zone.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: zone, ring: (f) => { focused = f; show(); }, act }));
    to.add([ring, zone]);
  };

  let layer = scene.add.container(0, 0);
  const render = () => {
    layer.destroy();
    layer = scene.add.container(0, 0);
    win.root.add(layer);
    if (dev) dev.notebook = { title: titleText?.text, card: view.card, person: view.person };
    const choose = (change: Partial<typeof view>) => () => {
      if (!free()) return;
      Object.assign(view, change);
      render();
    };

    // The tabs beside the title (board 15: no counts).
    const slots = foundFirst(notebookSlots(pub, state), state.notebook);
    const rows = conversationRows(pub, state);
    const label: Record<CardId, string> = { evidence: t('Evidence'), conversations: t('Conversations'), timeline: t('Timeline') };
    const tabH = (on: boolean) => (PHONE ? UI.touch + (on ? px(3) : 0) : on ? px(48) : px(44));
    const panelTop = P.y + (PHONE ? tabH(true) + px(4) : px(62)), pad = px(22);
    const tabX = Math.max(P.x + px(190), (titleText ? titleText.x + titleText.width : P.x) + px(24));
    const tabs = CARDS.map((id) => {
      const on = id === view.card;
      const name = scene.add.text(0, 0, label[id], style({ fontSize: PHONE ? UI.text : px(17) },on ? PALETTE.oxblood : PALETTE.ink, undefined, on ? { fontStyle: 'bold' } : {})).setOrigin(0, 0.5);
      return { id, on, name, w: name.width + 2 * pad };
    });
    const T = { x: P.x + px(14), y: panelTop, w: P.w - 2 * px(14), h: P.y + P.h - px(14) - panelTop };
    let tx = tabX;
    const placed = tabs.map((tab) => { const at = tx; tx += tab.w - 4; return { ...tab, x: at }; });
    const drawTab = (tab: (typeof placed)[number]) => {
      const h = tabH(tab.on), y = panelTop + 1 - h, r = 6;
      const g = scene.add.graphics().fillStyle(hex(tab.on ? PALETTE.ivoryLight : TAB_BACK[tab.id])).fillRoundedRect(tab.x, y, tab.w, h, { tl: r, tr: r, bl: 0, br: 0 })
        .lineStyle(1.5, hex(PALETTE.gilt)).beginPath();
      g.moveTo(tab.x, y + h).lineTo(tab.x, y + r).arc(tab.x + r, y + r, r, Math.PI, 1.5 * Math.PI).lineTo(tab.x + tab.w - r, y)
        .arc(tab.x + tab.w - r, y + r, r, 1.5 * Math.PI, 0).lineTo(tab.x + tab.w, y + h).strokePath();
      tab.name.setPosition(tab.x + pad, y + h / 2);
      layer.add([g, tab.name]);
    };
    // The back tabs, then the card (light paper, a gilt line) over their lower edge, then the chosen tab over the card's top edge.
    placed.filter((x) => !x.on).forEach(drawTab);
    const corners = { tl: 0, tr: 4, bl: 4, br: 4 };
    layer.add(scene.add.graphics().fillStyle(hex(PALETTE.ivoryLight)).fillRoundedRect(T.x, T.y, T.w, T.h, corners)
      .lineStyle(1.5, hex(PALETTE.gilt)).strokeRoundedRect(T.x, T.y, T.w, T.h, corners));
    placed.filter((x) => x.on).forEach(drawTab);
    for (const tab of placed) { // in Tab order, left to right
      const h = tabH(tab.on);
      clickable(layer, tab.x, panelTop + 1 - h, tab.w, h, choose({ card: tab.id, person: '' }));
    }

    // The card's content: an intro line, then items measured and paged by height.
    const x0 = T.x + px(24), width = T.w - 2 * px(24);
    const intro = {
      evidence: t('Everything I have found, in the order I found it. Click one to open its card again. Empty frames are things still out there.'),
      conversations: view.person ? '' : t('Everyone I have heard, and what about. Click a person to read what they said.'),
      timeline: t('Each row is a time, with what people told you about it. Red means two answers cannot both be true.'),
    }[view.card];
    let top = T.y + px(PHONE ? 6 : 14);
    if (intro && !PHONE) {
      const line = scene.add.text(x0, top, intro, style({ fontSize: px(15) },QUIET, width));
      layer.add(line);
      top += line.height + px(14);
    } else if (PHONE && view.card === 'timeline') { // review fix S8: the red legend on a phone too, as one short line
      const line = scene.add.text(x0, top, t('Red: two answers cannot both be true.'), style({ fontSize: UI.label }, '#8e2a2f', width));
      layer.add(line);
      top += line.height + px(6);
    }
    const items: Phaser.GameObjects.Container[] = [];
    const item = (parts: Phaser.GameObjects.GameObject[], h: number) => { const c = scene.add.container(x0, 0, parts).setSize(width, h); items.push(c); return c; };
    const nothing = () => layer.add(scene.add.text(x0, top, t('Nothing heard yet.'), style({ fontSize: PHONE ? UI.text : px(17) },PALETTE.ink, width)));
    let rowsW = width; // the rows' width: a person's page keeps the right for their Who's who card

    if (view.card === 'evidence') {
      const gap = px(14), tileW = Math.floor((width - (PER.tiles - 1) * gap) / PER.tiles), picH = Math.round((tileW * (PHONE ? 70 : 86)) / 200); // a phone: flatter, so two rows fit
      const empty = paint(scene, `nb:empty:${tileW}x${picH}`, tileW, picH, (c) => {
        c.fillStyle = 'rgba(232,219,190,.35)';
        c.fillRect(0, 0, tileW, picH);
        c.setLineDash([5, 4]);
        c.strokeStyle = 'rgba(184,146,74,.55)';
        c.lineWidth = 1.5;
        c.strokeRect(0.75, 0.75, tileW - 1.5, picH - 1.5);
      });
      for (let r = 0; r < slots.length; r += PER.tiles) {
        const parts: Phaser.GameObjects.GameObject[] = [];
        let rowH = picH;
        const inRow = slots.slice(r, r + PER.tiles);
        inRow.forEach((slot, k) => {
          const x = k * (tileW + gap);
          if (!slot.image) { parts.push(scene.add.image(x, 0, empty).setOrigin(0)); return; }
          parts.push(scene.add.rectangle(x, 0, tileW, picH, hex(TAN)).setOrigin(0));
          if (scene.textures.exists(slot.image)) { // the close-up covers the tile, centred
            const img = scene.add.image(0, 0, slot.image).setOrigin(0);
            const s = Math.max(tileW / img.width, picH / img.height), cw = tileW / s, ch = picH / s, cx = (img.width - cw) / 2, cy = (img.height - ch) / 2;
            parts.push(img.setCrop(cx, cy, cw, ch).setScale(s).setPosition(x - cx * s, -cy * s));
          }
          const lw = slot.newest ? 3 : 1.5;
          parts.push(scene.add.graphics().lineStyle(lw, hex(slot.newest ? PALETTE.oxblood : PALETTE.gilt)).strokeRect(x + lw / 2, lw / 2, tileW - lw, picH - lw));
          if (slot.newest) {
            const tag = scene.add.text(x + px(6) + px(8), px(6) + px(1), t('New'), style({ fontSize: px(14) },'#f6e7b8'));
            parts.push(scene.add.graphics().fillStyle(hex(PALETTE.oxblood)).fillRoundedRect(x + px(6), px(6), tag.width + 2 * px(8), tag.height + 2 * px(1), 2), tag);
          }
          const name = scene.add.text(x, picH + px(5), t(entryName(pub, slot.id)),
            style({ fontSize: PHONE ? UI.text : px(15) },slot.newest ? PALETTE.oxblood : PALETTE.ink, tileW, slot.newest ? { fontStyle: 'bold' } : {}));
          const wrapped = name.getWrappedText();
          if (PHONE && wrapped.length > 2) name.setText(`${wrapped[0]}\n${wrapped[1].replace(/\s*\S*$/, '')}…`); // its card shows the whole name
          parts.push(name);
          rowH = Math.max(rowH, name.y + name.height);
        });
        const row = item(parts, rowH + GAP);
        inRow.forEach((slot, k) => {
          if (slot.image) clickable(row, k * (tileW + gap), 0, tileW, rowH, () => busyWhile(() => evidenceCard(scene, pub, state, slot.id)));
        });
      }
    } else if (view.card === 'conversations' && !view.person) {
      // Board 16: slightly bigger text and more space between people.
      const d = px(50), sz = PHONE ? UI.text : px(17);
      for (const [k, r] of rows.entries()) {
        const name = scene.add.text(d + px(16), ROW_PAD, t(pub.characters.find((c) => c.id === r.id)?.name ?? r.id), style({ fontSize: PHONE ? UI.text : px(19) },PALETTE.mahogany, undefined, { fontStyle: 'bold' }));
        const topics = scene.add.text(name.x, name.y + name.height + px(3), r.topics.map((x) => t(x)).join('  ·  ') || t('Overheard'), style({ fontSize: PHONE ? UI.text : px(17) },PALETTE.ink, width - name.x, lines15(sz)));
        const h = Math.max(ROW_PAD + d, topics.y + topics.height) + ROW_PAD;
        const row = item([portrait(scene, d / 2, ROW_PAD + d / 2, faceFile(r.id), { w: d }), name, topics,
          ...(k < rows.length - 1 ? [scene.add.rectangle(0, h - 1, width, 1, RULE, 0.25).setOrigin(0)] : [])], h); // a thin rule between items
        clickable(row, 0, ROW_PAD / 2, width, h - ROW_PAD, choose({ person: r.id }));
      }
      if (!rows.length) nothing();
    } else if (view.card === 'conversations') {
      // One person's page (board 17): their portrait and name, then each line heard, topic over words, in the normal face;
      // their Who's who card on the right. A phone's way back to everyone is a plain ‹.
      const who = view.person, d = PHONE ? px(46) : px(96);
      rowsW = Math.round(width * 0.56);
      const back = button(scene, 0, top + px(23), PHONE ? '‹' : `‹  ${t('Everyone')}`, choose({ person: '' }), PHONE ? { width: UI.touch } : {});
      back.setX(x0 + rowsW - back.getBounds().width / 2);
      const big = portrait(scene, x0 + d / 2, top + d / 2, faceFile(who), { w: d }).setAlpha(met(pub, state, who) ? 1 : 0.4);
      const name = scene.add.text(x0 + d + px(20), top + d / 2, t(pub.characters.find((c) => c.id === who)?.name ?? who),
        PHONE ? { fontFamily: font, fontSize: UI.text, fontStyle: 'bold', color: PALETTE.ink, wordWrap: labelWrap(rowsW - d - px(20) - back.getBounds().width - px(20)) }
          : style({ fontFamily: TITLE_SERIF, fontSize: px(24) },PALETTE.ink, rowsW - d - px(20) - back.getBounds().width - px(20))).setOrigin(0, 0.5);
      layer.add([big, name, back]);
      // Spec 9.3: a person in the cat's room can be talked to from their page (Poirot's click is his hint, elsewhere).
      if (panel.from === 'Room' && !panel.wasBusy && who !== 'poirot' && characterArea(pub, state, who) === state.area) { // not over a card
        clickable(layer, x0, top, d, d, () => {
          if (!free()) return;
          closePanel(scene.game);
          openTalk(scene.game.scene.getScene('Room'), who);
        });
      }
      if (SUSPECTS.some((b) => b.id === who)) {
        const cx = x0 + rowsW + px(24);
        whoCard(scene, layer, { x: cx, y: T.y + px(14), w: T.x + T.w - px(14) - cx, h: T.h - 2 * px(14) }, pub, state, who);
      }
      top += d + px(PHONE ? 8 : 16);
      const lines = heardBy(pub, state, who);
      const smells = smellsBy(pub, state, who); // decision 9: each smell is a notebook entry, under the person's lines
      const zh = getLanguage() === 'zh';
      for (const [k, l] of lines.entries()) { // spaced and ruled like the Timeline rows (stage 5d item 3)
        const topic = t(l.topic), sz = PHONE ? UI.text : px(20);
        const head = scene.add.text(0, ROW_PAD, topic[0].toUpperCase() + topic.slice(1), style({ fontSize: PHONE ? UI.text : px(17) },PALETTE.mahogany, rowsW - px(12), { fontStyle: 'bold' }));
        const words = scene.add.text(0, head.y + head.height + px(3), segments(t(l.text)).map((g) => (!g.cat ? g.text : zh ? `（${g.text}）` : `(${g.text})`)).join(zh ? '' : ' '), // no italics (rule 2): the cat's lines in brackets until lane L5 restyles them
          style({ fontSize: PHONE ? UI.text : px(20) },PALETTE.ink, rowsW - px(12), lines15(sz)));
        const h = words.y + words.height + ROW_PAD;
        item([head, words, ...(k < lines.length - 1 ? [scene.add.rectangle(0, h - 1, rowsW, 1, RULE, 0.25).setOrigin(0)] : [])], h); // a thin rule between items
      }
      for (const [k, text] of smells.entries()) {
        const sz = PHONE ? UI.text : px(20);
        const head = scene.add.text(0, ROW_PAD, t('Smell'), style({ fontSize: PHONE ? UI.text : px(17) }, PALETTE.mahogany, rowsW - px(12), { fontStyle: 'bold' }));
        const words = scene.add.text(0, head.y + head.height + px(3), t(text), style({ fontSize: PHONE ? UI.text : px(20) }, PALETTE.ink, rowsW - px(12), lines15(sz)));
        const h = words.y + words.height + ROW_PAD;
        item([scene.add.rectangle(0, 0, rowsW, 1, RULE, 0.25).setOrigin(0), head, words], h); // a thin rule above, after the lines
      }
      if (!lines.length && !smells.length) nothing();
    } else {
      // Timeline: one column, a row per event (docs/plan/timeline-events.md): its time and what happened, its sources
      // (found items; a click opens the card), then the statements heard, each with the speaker's face and name.
      const cell = px(PHONE ? 4 : 8), face = px(24), indent = cell + px(16), sp = lines15(px(15));
      const ink = (clash: boolean) => (clash ? PALETTE.clash : PALETTE.ink);
      const strong = (clash: boolean) => (clash ? { fontStyle: 'bold' } : {});
      const events = timeline(pub, state.notebook, state.flags);
      for (const [k, r] of events.entries()) {
        const when = scene.add.text(cell, ROW_PAD, `${t(r.when)}: ${t(r.what)}`, style({ fontSize: px(15) }, PALETTE.ink, width - 2 * cell, { fontStyle: 'bold', ...sp }));
        const parts: Phaser.GameObjects.GameObject[] = [when];
        const hits: [number, number, number, number, () => void][] = [];
        let sy = when.y + when.height + px(4);
        for (const id of r.sources) {
          const txt = scene.add.text(indent, sy, `${t('Source')}: ${t(entryName(pub, id))}`, style({ fontSize: px(14) }, MUTED, width - indent - cell, sp));
          hits.push([txt.x, txt.y, txt.width, txt.height, () => busyWhile(() => evidenceCard(scene, pub, state, id))]);
          parts.push(txt);
          sy += txt.height + px(4);
        }
        for (const e of r.said) {
          const speaker = t(pub.characters.find((c) => c.id === e.who)?.name ?? e.who), wx = indent + face + px(7);
          const words = scene.add.text(wx, sy, `${speaker}: ${t(e.text)}`, style({ fontSize: px(15) }, ink(e.clash), width - wx - cell, { ...strong(e.clash), ...sp }));
          parts.push(words, portrait(scene, indent + face / 2, sy + face / 2, faceFile(e.who), { w: face, ring: false }),
            scene.add.circle(indent + face / 2, sy + face / 2, face / 2).setStrokeStyle(1.5, hex(e.clash ? PALETTE.clash : PALETTE.gilt)));
          const cues = pub.lines.some((l) => l.id === e.id) ? lineCues(pub, e.id) : sceneCues(pub, e.id);
          hits.push([indent, sy, face, face, () => { if (free()) openPanel(scene, 'suspects', e.who); }]); // the face opens the profile
          hits.push([wx, sy, words.width, words.height, () => busyWhile(() => playCues(scene, pub, cues))]);
          sy += Math.max(words.height, face) + px(4);
        }
        const h = sy - px(4) + ROW_PAD;
        const row = item([scene.add.rectangle(0, 0, width, h, hex(PALETTE.clash), r.clash ? 0.08 : 0).setOrigin(0), ...parts,
          ...(k < events.length - 1 ? [scene.add.rectangle(0, h - 1, width, 1, RULE, 0.25).setOrigin(0)] : [])], h); // a thin rule between items
        for (const [hx, hy2, hw, hh, act] of hits) clickable(row, hx, hy2, hw, hh, act);
      }
    }

    // The rows scroll under the intro (Gloria's rule 1: scroll, never pages).
    sc = scroller(scene, layer, { x: x0 - px(10), y: top, w: rowsW + px(20), h: T.y + T.h - FOOT - top });
    let y = top;
    for (const c of items) { sc.content.add(c.setY(y)); y += c.height; }
    sc.size(y - top);
  };
  render();
}
