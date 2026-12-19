import * as Phaser from 'phaser';
import type { GameState, PublicContent } from '../../shared/content.ts';
import { actions, characterArea, poirotHere, showReaction } from '../../shared/engine.ts';
import { entryName } from '../../shared/text.ts';
import { act, getState } from '../api.ts';
import { has } from '../assets.ts';
import { need } from '../loader.ts';
import { fontFor, getLanguage, labelWrap, t } from '../i18n.ts';
import { toPage } from '../room/camera.ts';
import { tagBox } from '../room/cat.ts';
import { figureAt, figureTalk, poirotBeside } from '../room/people.ts';
import { topicCards } from '../roomScreen.ts';
import { BAND, listLayout, MAX_ROWS, rowKind, scrolled, shownRows, type RowKind } from '../talkList.ts';
import { focusable, pushFocus } from '../ui/focus.ts';
import { icon as paintIcon, paint } from '../ui/paint.ts';
import { PILL } from '../ui/Menu.ts';
import { hex, K, PALETTE, px, UI } from '../ui/styles.ts';
import { GO_ON, playCues } from '../ui/CuePlayer.ts';
import { questionCue } from '../../shared/cues.ts';
import { touchWords } from '../platform.ts';
import { firstTime } from '../prefs.ts';
import { showSteps } from '../ui/Steps.ts';
import { entry } from './entry.ts';
import { redraw, tell } from './roomFlow.ts';

/** Poirot's first-talk line played this session (it plays while no line is in the notebook yet). */
let firstTalk = false;
const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * Talking to a person, over the room: the topic list beside them (an asked topic fades with a tick and replays, a new one
 * has a red dot), and last "Show something…" (R1): Poirot shows a find the person reacts to, newest first.
 * Lines play word for word from content. Only Poirot asks and shows (R1): without him the cat says so. Sniffing a person
 * is a spot by their feet (room/people.ts).
 */
export async function talk(scene: Phaser.Scene & { busy: boolean }, speaker: string): Promise<void> {
  if (scene.busy) return;
  scene.busy = true; // before any await, so two quick clicks open one overlay
  let gone = false;
  const shut = () => { gone = true; };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, shut);
  let changed = false;
  try {
    const pub = scene.registry.get('content') as PublicContent;
    let s = (await getState().catch(() => undefined))?.state;
    // Review fix M7: Alfred will not be questioned (text only until recorded: docs/review-fixes/voice-lines-C.md). A click on him says so in the cat's words, with or without Poirot.
    if (s && speaker === 'alfred' && !topicCards(pub, s, speaker).length && !showable(pub, s, speaker).length) {
      await playCues(scene, pub, [{ kind: 'cat', text: t('Alfred waves me away. He has nothing to say to a cat, or so he thinks.') }]);
      return;
    }
    if (s && !poirotHere(s)) { // R1: the cat cannot ask; the meow brings him (decision 15)
      await playCues(scene, pub, [{ kind: 'cat', text: t('Poirot asks the questions. Click me to meow, and he comes.') }]);
      return;
    }
    await poirotBeside(scene, speaker); // the person answers Poirot's question, so they face him; the list waits until he stands (M6)
    if (gone) return;
    const name = t(pub.characters.find((c) => c.id === speaker)?.name ?? speaker);
    // Until Close, or the person leaves (a line that opens an act can move them), or nothing is left to offer.
    while (s && !gone && characterArea(pub, s, speaker) === s.area && poirotHere(s)) {
      const cards = topicCards(pub, s, speaker);
      const finds = showable(pub, s, speaker);
      if (!cards.length && !finds.length) break;
      const images = await load(scene, cards.map((c) => c.image));
      if (gone) break;
      const state = s;
      const rows: Row[] = cards.map((c, k) => ({ label: up(t(c.topic)), kind: rowKind(pub, state, c.ids), image: images[k] }));
      if (finds.length) rows.push({ label: t('Show something…'), kind: 'plain' });
      if (!firstTalk && !s.notebook.some((id) => pub.lines.some((l) => l.id === id))) { // his first topic list: what asking is for
        firstTalk = true;
        await playCues(scene, pub, pub.cues['talk:first'] ?? []);
        if (gone) break;
      }
      const i = await choose(scene, t('Ask {name}').replace('{name}', name), rows, speaker);
      if (i < 0) break;
      if (i === cards.length) { // Show: which find
        const k = await choose(scene, t('Show {name}').replace('{name}', name), finds.map((id) => ({ label: up(t(entryName(pub, id))), kind: 'plain' })), speaker);
        if (k < 0) continue;
        const before = s;
        const out = await act({ type: 'show', item: finds[k], to: speaker }).catch(() => undefined);
        changed = true;
        if (!out) { s = undefined; break; }
        const said = showReaction(pub, before, out, speaker);
        if (said[0]) await ask(scene, pub, said[0]);
        if (gone) break;
        figureTalk(scene, speaker, true);
        for (const id of said) await entry(scene, pub, out, id);
        figureTalk(scene, speaker, false);
        await tell(scene, pub, out, ...said);
        s = out.state;
        continue;
      }
      await ask(scene, pub, cards[i].ids[0]);
      if (gone) break;
      for (const id of cards[i].ids) {
        const out = await act({ type: 'topic', speaker, line: id }).catch(() => undefined);
        changed = true;
        if (!out) { s = undefined; break; } // refused or offline: redraw from the saved state
        figureTalk(scene, speaker, true);
        await entry(scene, pub, out, id);
        figureTalk(scene, speaker, false);
        await tell(scene, pub, out, id);
        s = out.state;
      }
    }
  } finally { // an error never leaves the room deaf to clicks
    if (!gone) { // else the room was rebuilt meanwhile, and its own create sets busy
      scene.events.off(Phaser.Scenes.Events.SHUTDOWN, shut);
      if (changed && firstTime(LOG_FLAG)) await pointToLog(scene); // review fix S10: once, where the words are kept
      scene.busy = false;
      if (changed) redraw(scene); // the "…" bubbles, the people and the scenes redraw from the new state
    }
  }
}

/** The one-off flag of the pointer to the Conversations card (prefs.ts firstTime). */
export const LOG_FLAG = 'talk-log';

/** After the first talk: one step card at the menu, saying the notebook keeps what was said, under Conversations. */
async function pointToLog(scene: Phaser.Scene): Promise<void> {
  const off = (scene.scale.gameSize.width - 1920) / 2;
  await showSteps(scene, [{ text: touchWords(t('What they said is kept: Menu, then Notebook, then Conversations.')), at: { x: 1920 + off - PILL.right - PILL.w, y: PILL.bottom - px(52), w: PILL.w, h: px(52) } }], { force: true });
}

/**
 * Poirot asks the line's question first (D6), in his bubble: voiced from voices/q-<id>.mp3 when it is recorded, else
 * shown for the reading time. A click or a go-on key goes straight to the answer, the voice cut.
 */
export async function ask(scene: Phaser.Scene, pub: PublicContent, id: string): Promise<void> {
  const q = questionCue(pub, id);
  if (!q) return;
  let go = () => {};
  const went = new Promise<void>((resolve) => { go = resolve; });
  const keys = scene.input.keyboard;
  scene.input.once('pointerup', go);
  for (const k of GO_ON) keys?.once(k, go);
  await playCues(scene, pub, [q], { until: went });
  scene.input.off('pointerup', go);
  for (const k of GO_ON) keys?.off(k, go);
}

/** What Poirot can show `speaker` (R1): the finds the engine offers, so only ones they react to, newest first. */
export const showable = (pub: PublicContent, s: GameState, speaker: string): string[] => {
  const offered = new Set(actions(pub, s).flatMap((a) => (a.type === 'show' && a.to === speaker ? [a.item] : [])));
  return s.notebook.filter((id) => offered.has(id)).reverse();
};

/** The cards' close-ups, loaded: each file that exists and is now a texture, else undefined (the card has no picture). */
async function load(scene: Phaser.Scene, files: (string | undefined)[]): Promise<(string | undefined)[]> {
  const ok = files.map((f) => (f && has(f) ? f : undefined));
  await need(scene, ok);
  return ok.map((f) => (f && scene.textures.exists(f) ? f : undefined));
}

interface Row { label: string; kind: RowKind; image?: string }

// The board's colours: row text, the "Ask John" heading, the red dot.
const TEXT = '#f3ead6', HEAD = '#e6d2a0', DOT = '#c9474f';
/** A phone: rows at the text minimum, tighter, at most a third of the screen wide and half its height (stage 5b, board 11). */
const PHONE = K > 1;
const TICK = 'M5 12.5l4.5 4.5L19 7.5', DOWN = 'M6 9l6 6 6-6', UP = 'M6 15l6-6 6 6';

/**
 * The topic list beside the person (board Talk), until a row is chosen: its index, or -1 for a click anywhere else or Esc
 * (no Close or Goodbye row, plan 2.8). Translucent green rows in the bubble style, as wide as the longest question needs.
 * At most three show; the wheel, a drag or the arrows scroll the rest in, row by row. Tab moves through the shown rows
 * and Enter or Space acts.
 */
function choose(scene: Phaser.Scene, title: string, rows: Row[], speaker: string): Promise<number> {
  const font = fontFor(getLanguage());
  const padX = px(PHONE ? 10 : 16), padY = px(PHONE ? 4 : 9), gap = px(PHONE ? 6 : 10), r = px(10), icon = px(16), dot = px(8), ring = px(3);
  const minH = Math.max(UI.touch, 62); // the board's 46 px row, or the touch minimum (a phone's is taller)
  const page = scene.scale.gameSize;
  const parts: Phaser.GameObjects.GameObject[] = [];
  const unfocus = pushFocus(); // Tab stays in the list until it closes
  let unplate = () => {};
  let dragged = false;
  return new Promise((resolve) => {
    const done = (i: number) => {
      unplate();
      scene.events.off(Phaser.Scenes.Events.SHUTDOWN, gone);
      scene.input.keyboard?.off('keydown-ESC', gone);
      scene.input.off('wheel', wheel);
      scene.input.off('pointerdown', press);
      scene.input.off('pointermove', drag);
      unfocus();
      parts.forEach((o) => o.destroy());
      resolve(i);
    };
    const gone = () => done(-1);
    const pick = (i: number) => { if (!dragged) done(i); };
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, gone);
    // A click beside the list closes it, and never reaches the floor (the cat does not walk).
    parts.push(scene.add.rectangle(-1920, -1080, 3 * 1920, 3 * 1080, 0x000000, 0.001).setOrigin(0).setDepth(20).setInteractive().on('pointerup', () => pick(-1)));
    const mark = (d: string, stroke: number) => paint(scene, `talk-icon-${d.length}-${icon}`, icon, icon, (c) => paintIcon(c, d, 0, 0, icon, PALETTE.giltLight, stroke));
    /** The rows and the heading at width W, not yet placed, and the width each row's own content needs. */
    const build = (W: number) => {
      const built = rows.map((row, i) => {
        const kids: (Phaser.GameObjects.Image | Phaser.GameObjects.Text)[] = [];
        let left = padX;
        if (row.kind === 'asked') {
          kids.push(scene.add.image(left, 0, mark(TICK, 2.4)).setOrigin(0, 0.5));
          left += icon + gap;
        }
        const thumb = minH - 2 * px(6); // a topic about a found item shows its small close-up (1.1)
        const pic = row.image ? scene.add.image(left + thumb / 2, 0, row.image) : undefined;
        if (pic) { pic.setScale(thumb / Math.max(pic.width, pic.height)); kids.push(pic); left += thumb + gap; }
        const tail = padX + (row.kind === 'new' ? dot + gap : 0), right = W - tail;
        const text = scene.add.text(left, 0, row.label, {
          fontFamily: font, fontSize: PHONE ? UI.text : px(17), color: TEXT, lineSpacing: px(PHONE ? 1 : 3), wordWrap: labelWrap(right - left),
        }).setOrigin(0, 0.5);
        kids.push(text);
        const h = Math.max(minH, Math.ceil(text.height + 2 * padY));
        kids.forEach((k) => k.setY(h / 2));
        const plate = scene.add.graphics();
        const focus = scene.add.graphics().lineStyle(2, hex(PALETTE.giltLight)).strokeRoundedRect(-ring, -ring, W + 2 * ring, h + 2 * ring, r + ring).setVisible(false);
        const draw = (over: boolean) => plate.clear().fillStyle(0x16281f, over ? 0.84 : 0.72).fillRoundedRect(0, 0, W, h, r)
          .lineStyle(1.5, over ? hex(PALETTE.giltLight) : 0xc9a862, over ? 1 : 0.55).strokeRoundedRect(0.75, 0.75, W - 1.5, h - 1.5, r);
        draw(false);
        const hit = scene.add.zone(0, 0, W, h).setOrigin(0).setInteractive({ useHandCursor: true })
          .on('pointerover', () => draw(true)).on('pointerout', () => draw(false)).on('pointerup', () => pick(i));
        const dotMark = row.kind === 'new' ? [scene.add.circle(W - padX - dot / 2, h / 2, dot / 2, hex(DOT))] : [];
        const box = scene.add.container(0, 0, [focus, plate, ...kids, ...dotMark, hit]).setDepth(21).setAlpha(row.kind === 'asked' ? 0.55 : 1);
        box.once(Phaser.GameObjects.Events.DESTROY, focusable({ obj: box, ring: (on) => { focus.setVisible(on); draw(on); }, act: () => done(i), can: () => box.visible }));
        return { box, hit, h, need: Math.ceil(text.x + text.width + tail) };
      });
      const head = scene.add.text(0, 0, title, {
        fontFamily: font, fontSize: PHONE ? UI.label : px(14), fontStyle: 'bold', color: HEAD, shadow: { offsetY: 1, blur: 3, color: 'rgba(0,0,0,.7)', fill: true }, wordWrap: labelWrap(W),
      }).setDepth(21);
      return { W, built, head };
    };
    const drop = (b: ReturnType<typeof build>) => [...b.built.map((x) => x.box), b.head].forEach((o) => o.destroy());
    // As wide as the longest question needs (rule 5), up to the cap: a third of a phone's screen.
    const cap = PHONE ? Math.floor(page.width / 3) : px(380);
    let list = build(cap);
    const need = Math.max(...list.built.map((b) => b.need), list.head.width);
    if (need < cap) { drop(list); list = build(need); }
    const { W, built, head } = list;
    parts.push(...built.map((b) => b.box), head);
    // A phone's band: from near the top (or under the menu pill, for a list that reaches it), at most half the screen tall.
    const pillLeft = page.width - PILL.right - PILL.w - (page.width - 1920) / 2; // in page pixels
    const side = (page.width - 1920) / 2; // the canvas beyond each side of the page
    const band = (x: number, w: number) => (!PHONE ? BAND : { top: x + w > pillLeft - BAND.edge ? PILL.bottom + px(6) : px(10), bottom: 1080 - px(8), left: BAND.edge - side, right: 1920 + side - BAND.edge });
    const tall = PHONE ? 540 : BAND.bottom - BAND.top; // the most the list may take
    const o = { head: head.height + px(PHONE ? 4 : 8), gap: px(PHONE ? 4 : 8), side: PHONE ? 150 : px(110), chest: px(88) }, fig = figureAt(scene, speaker);
    const ARROW = Math.ceil(icon * 1.5); // the room kept under the last row for the down arrow
    /** A scroll arrow; its touch zone (UI.touch tall) reaches away from the rows (`dy` 1 down, 0 centred), never over them. */
    const arrow = (d: string, by: number, w: number, dy: number) => {
      const c = scene.add.container(0, 0, [
        scene.add.image(0, 0, paint(scene, `talk-arrow-${d.length}-${icon}`, ARROW, ARROW, (g) => paintIcon(g, d, 0, 0, ARROW, PALETTE.giltLight, 2.4))),
        scene.add.zone(0, dy * (UI.touch - ARROW) / 2, w, UI.touch).setInteractive({ useHandCursor: true }).on('pointerup', () => scroll(by)),
      ]).setDepth(21.5);
      parts.push(c);
      return c;
    };
    const more = built.length > MAX_ROWS ? { up: arrow(UP, -1, UI.touch, 0), down: arrow(DOWN, 1, W, 1) } : undefined;
    // How many more rows wait below, beside the arrow, so a hidden question is not missed (lane C report, Should 2).
    const moreText = scene.add.text(0, 0, '', { fontFamily: font, fontSize: PHONE ? UI.label : px(14), color: HEAD, shadow: { offsetY: 1, blur: 3, color: 'rgba(0,0,0,.8)', fill: true } })
      .setOrigin(0, 0.5).setDepth(21.5).setVisible(false);
    parts.push(moreText);
    let start = 0;
    const place = () => {
      const heights = built.map((b) => b.h);
      const n = shownRows(heights, start, tall - o.head - (more ? ARROW + px(4) : 0), o.gap);
      const shown = heights.slice(start, start + n);
      const room = more ? [...shown.slice(0, -1), shown[n - 1] + ARROW + px(4)] : shown; // the down arrow's place under the last row
      const first = listLayout(fig, figureAt(scene, 'poirot')?.x, W, room, { ...o, band: PHONE ? band(0, 0) : BAND });
      const at = PHONE ? listLayout(fig, figureAt(scene, 'poirot')?.x, W, room, { ...o, band: band(first.x, W) }) : first;
      head.setPosition(at.x + px(4), at.head);
      built.forEach((b, i) => {
        const on = i >= start && i < start + n;
        b.box.setVisible(on).setPosition(at.x, on ? at.rows[i - start] : -9999);
        if (b.hit.input) b.hit.input.enabled = on;
      });
      if (more) { // the scroll hint: an arrow above or below while rows wait there
        const top = at.rows[0], bottom = at.rows[n - 1] + shown[n - 1];
        more.up.setVisible(start > 0).setPosition(at.x + W - UI.touch / 2, Math.min(at.head + head.height / 2, top - UI.touch / 2));
        more.down.setVisible(start + n < built.length).setPosition(at.x + W / 2, bottom + px(2) + ARROW / 2);
        moreText.setText(t('{n} more').replace('{n}', String(built.length - start - n))).setPosition(at.x + W / 2 + ARROW, bottom + px(2) + ARROW / 2).setVisible(more.down.visible);
        for (const a of [more.up, more.down]) (a.list[1] as Phaser.GameObjects.Zone).input!.enabled = a.visible;
      }
      cover({ x: at.x, y: at.head, w: W, h: at.rows[n - 1] + room[n - 1] - at.head });
      return n;
    };
    // The room's door tags under the list hide meanwhile (on a phone all of them, and its plaque): the list would sit on them.
    const tags = scene.children.list.filter((o) => o.name.startsWith('door-tag:') && (o as Phaser.GameObjects.Container).visible) as Phaser.GameObjects.Container[];
    const plate = PHONE ? (scene as Phaser.Scene & { plate?: Phaser.GameObjects.Container }).plate : undefined;
    let under: Phaser.GameObjects.Container[] = [];
    unplate = () => { under.forEach((o) => { if (o.active) o.setVisible(true); }); under = []; };
    function cover(r: { x: number; y: number; w: number; h: number }) {
      unplate();
      const m = px(8), hit = (t: Phaser.GameObjects.Container) => {
        const b = tagBox(t), a = toPage(scene, { x: b.x, y: b.y }), z = toPage(scene, { x: b.x + b.w, y: b.y + b.h });
        return a.x < r.x + r.w + m && z.x > r.x - m && a.y < r.y + r.h + m && z.y > r.y - m;
      };
      under = [...(plate?.visible ? [plate] : []), ...tags.filter((t) => PHONE || hit(t))];
      under.forEach((o) => o.setVisible(false));
    }
    let shownN = place();
    const scroll = (by: number) => {
      const next = scrolled(start, by, built.length, shownN);
      if (next === start) return;
      start = next;
      shownN = place();
    };
    const wheel = (_p: unknown, _o: unknown, _dx: number, dy: number) => { if (dy) scroll(dy > 0 ? 1 : -1); };
    let fromY: number | undefined;
    const press = (p: Phaser.Input.Pointer) => { fromY = p.y; dragged = false; };
    const drag = (p: Phaser.Input.Pointer) => { // a swipe scrolls a row per row height moved, and is not a tap
      if (!p.isDown || fromY === undefined || built.length <= MAX_ROWS) return;
      const step = minH * 0.6;
      if (Math.abs(p.y - fromY) < step) return;
      dragged = true;
      scroll(p.y < fromY ? 1 : -1);
      fromY = p.y;
    };
    scene.input.on('wheel', wheel);
    scene.input.on('pointerdown', press);
    scene.input.on('pointermove', drag);
    scene.input.keyboard?.on('keydown-ESC', gone);
  });
}
