import * as Phaser from 'phaser';
import type { GameState, PublicContent } from '../../shared/content.ts';
import { labelLine, profileView, SUSPECT_GROUPS, SUSPECTS, TREE, treeName, whoLayout, type SuspectBox } from '../../shared/tree.ts';
import type { Box } from '../rooms.ts';
import { fontFor, getLanguage, labelWrap, t } from '../i18n.ts';
import { closePanel, openPanel, type Panel } from '../scenes/Panel.ts';
import { button } from '../ui/Button.ts';
import { playCues } from '../ui/CuePlayer.ts';
import { focusable } from '../ui/focus.ts';
import { portrait } from '../ui/Portrait.ts';
import { scroller } from '../ui/Scroll.ts';
import { phoneHeight } from '../ui/Window.ts';
import { hex, K, PALETTE, px, UI } from '../ui/styles.ts';
import { faceFile } from './face.ts';
import { notebookPeople } from './model.ts';
import { smellsBy } from '../roomScreen.ts';

type Text = Phaser.GameObjects.Text;
const RED = '#8e2a2f', GREY = '#6e6660'; // a phone's section names and roles (stage 5c F10)

/**
 * The Who's who window (spec: Who's who; board Suspects): on the left the family tree, the household and the village;
 * on the right the detail card of the selected person (`arg` their id; else the first with a profile). From the opening
 * (`arg` 'opening'), it plays the tree lines, then closes. On a phone the tree and the card take turns in the window,
 * the card with a Back button; the tree scrolls when it is taller than the window.
 */
export function draw(scene: Phaser.Scene, pub: PublicContent, state: GameState, arg?: string): void {
  const panel = scene as Panel;
  const font = fontFor(getLanguage()), phone = K > 1;
  const win = panel.win, title = win.title; // none on a phone (stage 5c F10)
  const add = <T extends Phaser.GameObjects.GameObject>(layer: Phaser.GameObjects.Container, o: T): T => { layer.add(o); return o; };
  if (title) {
    win.root.add(scene.add.text(title.x + title.width + px(24), title.y + title.height / 2, t('Click a face to see what you know about them.'), {
      fontFamily: font, fontSize: UI.text, color: PALETTE.ink, wordWrap: labelWrap(win.paper.x + win.paper.w - title.x - title.width - px(54)),
    }).setOrigin(0, 0.5));
  }
  const L = whoLayout(win.paper, title ? title.y + title.height + px(12) : win.paper.y + px(8), px(15), phone, phoneHeight(46));
  const treePage = scene.add.container(0, 0), cardLayer = scene.add.container(0, 0);
  win.root.add([treePage, cardLayer]);
  const seen = { ...L.tree, h: L.card.h }; // the part of the tree on screen: it scrolls when taller (a phone)
  treePage.add(scene.add.graphics().fillStyle(hex(PALETTE.ivoryLight)).fillRect(seen.x, seen.y, seen.w, seen.h).lineStyle(2, hex(PALETTE.gilt), 0.7).strokeRect(seen.x + 1, seen.y + 1, seen.w - 2, seen.h - 2));
  const sc = scroller(scene, treePage, seen), treeLayer = sc.content;

  // The tree.
  const size = px(15); // names and headings 15 board px, roles 14 (19 game px at least)
  const head = { fontFamily: font, fontSize: px(15), fontStyle: 'bold', color: PALETTE.ink };
  // Section names: on a phone in small red capitals (stage 5c F10).
  const section = (s: string) => (phone ? s.toUpperCase() : s);
  const sectionStyle = { ...head, fontSize: phone ? UI.label : px(15), ...(phone ? { color: RED } : {}) };
  const pad = L.spot({ id: '', short: '', row: 0, col: -0.5 }).x - L.tree.x; // the tree's inner margin
  const g = add(treeLayer, scene.add.graphics().lineStyle(2, hex(PALETTE.gilt)));
  const dims = (b: SuspectBox) => (b.row === 2 ? L.small : L.big);
  const at = (id: string) => { const b = SUSPECTS.find((x) => x.id === id)!; return { ...L.spot(b), h: dims(b)[1], w: dims(b)[0] }; };
  for (const [a, b] of TREE.married) { // a gilt double line between husband and wife
    const [l, r] = [at(a), at(b)].sort((p, q) => p.x - q.x);
    for (const dy of [-4, 4]) g.lineBetween(l.x + l.w / 2 + 6, l.y + dy, r.x - r.w / 2 - 6, r.y + dy);
  }
  const father = at(TREE.sons.father), sons = TREE.sons.sons.map(at);
  const barY = sons[0].y - sons[0].h / 2 - 16;
  const xs = [father.x, ...sons.map((s) => s.x)];
  g.lineBetween(father.x, father.y + father.h / 2, father.x, barY).lineBetween(Math.min(...xs), barY, Math.max(...xs), barY);
  for (const s of sons) g.lineBetween(s.x, barY, s.x, s.y - s.h / 2 - 6);
  // Headings: the family over the tree, the household and the village over the bottom row, a line between them.
  const row2 = L.rowY[2] - L.small[1] / 2;
  const headY = row2 - labelLine(size) - (phone ? 4 : 12);
  add(treeLayer, scene.add.text(L.tree.x + pad, L.tree.y + 12, section(t('The family')), sectionStyle));
  g.lineStyle(1, hex(PALETTE.gilt), 0.8).lineBetween(L.tree.x + pad, headY - 14, L.tree.x + L.tree.w - pad, headY - 14);
  for (const grp of SUSPECT_GROUPS) add(treeLayer, scene.add.text(L.spot({ id: '', short: '', row: 2, col: grp.col }).x - L.colW[1] / 2 + 6, headY, section(t(grp.text)), sectionStyle));
  const split = L.spot({ id: '', short: '', row: 2, col: SUSPECT_GROUPS[1].col - 0.5 }).x;
  g.lineStyle(1, hex(PALETTE.gilt), 0.8).lineBetween(split, headY, split, L.rowY[2] + L.small[1] / 2 + 2 * labelLine(size));

  let selected = SUSPECTS.find((b) => b.id === arg)?.id ?? SUSPECTS.find((b) => profileView(pub, state.notebook, b.id))!.id;
  const marks = new Map<string, { ring: Phaser.GameObjects.Ellipse; name: Text }>();
  const select = (id: string) => {
    selected = id;
    for (const [k, m] of marks) { m.ring.setVisible(k === id); m.name.setColor(k === id ? PALETTE.oxblood : PALETTE.ink); }
    cardLayer.removeAll(true);
    whoCard(scene, cardLayer, L.card, pub, state, id, {
      back: phone ? () => { cardLayer.setVisible(false); treePage.setVisible(true); } : undefined,
      notebook: () => { if (!panel.busy) openPanel(scene, 'notebook', id); },
    });
    if (phone) { treePage.setVisible(false); cardLayer.setVisible(true); }
  };
  for (const b of SUSPECTS) {
    const { x, y } = L.spot(b), [w, h] = dims(b), wrap = L.colW[b.row === 2 ? 1 : 0] - 8;
    const img = add(treeLayer, portrait(scene, x, y, faceFile(b.id), { w, h }));
    const ring = add(treeLayer, scene.add.ellipse(x, y, w + 16, h + 16).setStrokeStyle(3, hex(PALETTE.oxblood)).setVisible(false));
    const focus = add(treeLayer, scene.add.ellipse(x, y, w + 26, h + 26).setStrokeStyle(3, hex(PALETTE.gilt)).setVisible(false));
    const label = { fontFamily: font, align: 'center', backgroundColor: PALETTE.ivoryLight, wordWrap: labelWrap(wrap) };
    const name = add(treeLayer, scene.add.text(x, y + h / 2 + 6, t(treeName(pub, b)), { ...label, ...head, color: PALETTE.ink }).setOrigin(0.5, 0));
    add(treeLayer, scene.add.text(x, name.y + name.height, t(b.short), { ...label, fontSize: px(14), color: phone ? GREY : PALETTE.mahogany }).setOrigin(0.5, 0));
    marks.set(b.id, { ring, name });
    img.setInteractive({ useHandCursor: true }).on('pointerup', (p: Phaser.Input.Pointer) => { if (!sc.dragged() && sc.inView(p)) select(b.id); });
    img.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: img, ring: (f) => focus.setVisible(f), act: () => select(b.id) }));
  }

  select(selected);
  sc.size(L.tree.h);
  if (phone) { cardLayer.setVisible(arg !== undefined && arg !== 'opening'); treePage.setVisible(!cardLayer.visible); }

  if (arg === 'opening') void (async () => {
    await playCues(scene, pub, pub.cues.tree ?? []);
    // The player may have closed it, or opened a notebook page meanwhile: then the player closes it.
    if (panel.below && panel.kind === 'suspects' && panel.arg === 'opening') closePanel(scene.game);
  })();
}

/**
 * A person's detail card in `c` (board Suspects; the same on a phone and beside their notebook page): portrait, full
 * name and relation, then what the cat knows (facts once their source is found, the open questions), which scrolls.
 * The foot has `back` (a phone's way back to the tree) and, for people with a notebook page, `notebook`.
 */
export function whoCard(scene: Phaser.Scene, layer: Phaser.GameObjects.Container, c: Box, pub: PublicContent, state: GameState, id: string,
  foot: { back?: () => void; notebook?: () => void } = {}): void {
  const font = fontFor(getLanguage()), add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { layer.add(o); return o; };
  const inset = px(18), b = SUSPECTS.find((x) => x.id === id)!, view = profileView(pub, state.notebook, b.id);
  add(scene.add.graphics().fillStyle(hex(PALETTE.ivoryLight)).fillRect(c.x, c.y, c.w, c.h).lineStyle(2, hex(PALETTE.gilt), 0.7).strokeRect(c.x + 1, c.y + 1, c.w - 2, c.h - 2));
  const phone = K > 1, [pw, ph] = phone ? [px(66), px(78)] : [px(118), px(140)]; // a phone's text is large: a smaller portrait leaves the name room
  add(portrait(scene, c.x + inset + pw / 2, c.y + inset + ph / 2, faceFile(b.id), { w: pw, h: ph }));
  const tx = c.x + inset + pw + px(18), tw = c.x + c.w - inset - tx;
  const name = add(scene.add.text(tx, c.y + inset, t(treeName(pub, b)), { fontFamily: font, fontSize: phone ? UI.title : px(28), color: PALETTE.ink, wordWrap: labelWrap(tw) }));
  const rel = add(scene.add.text(tx, name.y + name.height + 6, t(view?.relation ?? b.short), { fontFamily: font, fontSize: phone ? UI.text : px(15), color: PALETTE.ink, wordWrap: labelWrap(tw) }));
  const ruleY = Math.max(c.y + inset + ph + 10, rel.y + rel.height) + px(12);
  add(scene.add.graphics().lineStyle(1, hex(PALETTE.gilt)).lineBetween(c.x + inset, ruleY, c.x + c.w - inset, ruleY));

  const hasFoot = !!foot.back || (!!foot.notebook && notebookPeople(pub).includes(b.id));
  const footY = c.y + c.h - inset - px(46) / 2; // the buttons' centre line
  const bodyTop = ruleY + px(12), bodyBottom = hasFoot ? footY - px(46) / 2 - px(10) : c.y + c.h - inset;
  const indent = Math.round(px(15) * 1.2);
  const body = { fontFamily: font, fontSize: phone ? UI.text : px(15), color: PALETTE.ink, lineSpacing: 4, wordWrap: { width: c.w - 2 * inset - indent - px(8), useAdvancedWrap: true } };
  const sc = scroller(scene, layer, { x: c.x + inset, y: bodyTop, w: c.w - 2 * inset, h: bodyBottom - bodyTop });
  // Each item: a heading, or a fact (•) or an open question (?) with its mark in the margin. An answered question fades.
  let y = bodyTop;
  const put = (text: string, mark?: string, alpha = 1, gap = mark ? 8 : 6) => {
    const o = scene.add.text(c.x + inset + (mark ? indent : 0), y, text, mark ? body : { ...body, fontStyle: 'bold' }).setAlpha(alpha);
    sc.content.add(mark ? [o, scene.add.text(c.x + inset + 4, y, mark, body).setAlpha(alpha)] : o);
    y += o.height + gap;
  };
  const titles = { where: t('Where they say they were'), gain: t('What they gain'), known: t('What we know') };
  for (const f of view?.fields ?? []) {
    put(titles[f.key]);
    const facts = f.facts.length ? f.facts.map((x) => t(x)) : [t('Nothing yet.')];
    facts.forEach((fact, i) => put(fact, '•', 1, i === facts.length - 1 ? 8 + px(10) : 8));
  }
  const smells = smellsBy(pub, state, b.id); // decision 9: what the cat smelled on them, as in the notebook
  if (smells.length) {
    put(t('What I smelled'));
    smells.forEach((x, i) => put(t(x), '•', 1, i === smells.length - 1 ? 8 + px(10) : 8));
  }
  if (view?.questions.length) {
    put(t('Open questions'));
    for (const q of view.questions) put(t(q.text), '?', q.answered ? 0.4 : 1);
  }
  sc.size(y - bodyTop);

  if (foot.back) {
    const back = add(button(scene, 0, footY, t("‹ Who's who"), foot.back));
    back.x = c.x + inset + back.getBounds().width / 2;
  }
  if (foot.notebook && notebookPeople(pub).includes(b.id)) {
    const nb = add(button(scene, 0, footY, t('Notebook page'), foot.notebook, { kind: 'primary' }));
    nb.x = c.x + c.w - inset - nb.getBounds().width / 2;
  }
}
