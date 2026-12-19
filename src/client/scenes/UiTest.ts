// A hidden test page of the shared components and their states (step 5.2). Only in dev, with ?uitest in the address
// (?uitest=window for the window page); the player's menu never reaches it. Its small captions are for developers, in English.
import * as Phaser from 'phaser';
import type { PublicContent } from '../../shared/content.ts';
import { portrait as portraitFile } from '../../shared/cues.ts';
import { url } from '../assets.ts';
import { t } from '../i18n.ts';
import { bubble } from '../ui/Bubble.ts';
import { chip } from '../ui/Chip.ts';
import { closeButton } from '../ui/CloseButton.ts';
import { clueGlow } from '../ui/ClueGlow.ts';
import { doorTag } from '../ui/DoorTag.ts';
import { menu, MENU_ICONS } from '../ui/Menu.ts';
import { plaque } from '../ui/Plaque.ts';
import { portrait } from '../ui/Portrait.ts';
import { subtitle } from '../ui/Subtitle.ts';
import { button } from '../ui/Button.ts';
import { notify } from '../ui/Notice.ts';
import { showSteps } from '../ui/Steps.ts';
import { faceFile } from '../panels/face.ts';
import { openWindow } from '../ui/Window.ts';
import { K, PALETTE, px, SERIF } from '../ui/styles.ts';

const ROOM = 'images/room/A02.png';
const FACES = ['john', 'poirot', 'evie', 'cynthia'].map(portraitFile);
const ITEMS = (['notebook', 'map', 'suspects', 'hint', 'solve', 'settings'] as const).map((id) => ({
  id, label: t(id === 'solve' ? 'Solve' : id[0].toUpperCase() + id.slice(1)), icon: MENU_ICONS[id],
}));

export class UiTest extends Phaser.Scene {
  constructor() { super('UiTest'); }

  preload() {
    for (const f of [ROOM, ...FACES, faceFile('cat')]) this.load.image(f, url(f));
  }

  create() {
    const page = new URLSearchParams(location.search).get('uitest');
    const pub = this.registry.get('content') as PublicContent;
    const note = (x: number, y: number, s: string) => this.add.text(x, y, s, { fontFamily: SERIF, fontSize: 19, color: '#ffffff', backgroundColor: 'rgba(0,0,0,.55)', padding: { x: 6, y: 2 } });
    this.add.image(960, 540, ROOM).setDisplaySize(1920, 1080);
    plaque(this, 27, 24, t(pub.areas.find((a) => a.id === 'A02')!.name.split(',')[0]), { fade: false });

    // The menu: folded with its dot (top right), and open with Notebook lit, Solve greyed and a dot on Hint.
    menu(this, { items: ITEMS, enabled: () => true, badge: () => true, onPick: () => undefined });
    if (K === 1) { // a phone's open menu is a column the size of the page: see the room shots
      const open = menu(this, { items: ITEMS, enabled: (id) => id !== 'solve', active: () => 'notebook', glow: (id) => id === 'hint', onPick: () => undefined });
      open.container.setY(110);
      note(1080, 205, 'menu open: Notebook lit, Solve greyed, Hint glowing (above: folded, with its dot)');
    }

    if (page === 'window') return this.windowPage(note);
    if (page && ['notice', 'notices', 'steps'].includes(page)) return this.stage8Page(page, pub);
    if (K > 1) return this.phonePage(note);

    // Where the Main board puts them: the door tag, the bolted door, the glow on the jug, the cat's bubble.
    doorTag(this, 1810, 428, "Alfred's room", () => undefined);
    doorTag(this, 1030, 376, 'Bolted', () => undefined, { locked: true });
    note(1690, 466, 'door tag');
    note(960, 410, 'bolted door tag');
    clueGlow(this, 1269, 505, 59, 77, 'strong');
    note(1215, 560, 'glow: strong (hover)');
    bubble(this, 800, 224, 'Up I go. A brown bottle behind the jug, and it smells bitter. Humans drink this on purpose?', {
      steps: [{ label: 'Jump up', state: 'done' }, { label: 'Sniff', state: 'now' }, { label: 'Look', state: 'next' }],
    });
    note(800, 196, 'bubble with steps');

    // The rest on the carpet: a paged bubble, the other glows, buttons, chips and portraits on a strip of paper, a subtitle.
    bubble(this, 1380, 620, 'She took her tonic every night, and the bottle was nearly empty.', { page: '1 of 2' });
    note(1380, 592, 'bubble with a page counter');
    clueGlow(this, 1560, 850, 80, 100, 'steady');
    clueGlow(this, 1760, 850, 80, 100, 'breathe');
    note(1500, 910, 'glow: steady');
    note(1680, 910, 'glow: breathe (6 s)');
    this.add.rectangle(40, 620, 1240, 250, Phaser.Display.Color.HexStringToColor(PALETTE.ivory).color).setOrigin(0).setStrokeStyle(2, 0xb8924a);
    button(this, 160, 680, t('Tell Poirot'), () => undefined, { kind: 'primary' });
    button(this, 360, 680, 'Not yet', () => undefined);
    button(this, 540, 680, 'Replay', () => undefined, { enabled: false });
    closeButton(this, 700, 680, () => undefined);
    let x = 780;
    for (const s of ["Emily's bedroom", 'Dorcas', 'Poison']) x += chip(this, x, 664, s).width + 12;
    note(60, 724, 'primary, secondary, disabled, close (with its focus ring after Tab), chips');
    for (const [i, f] of FACES.entries()) portrait(this, 120 + i * 130, 806, f, { w: 86, h: i % 2 ? 86 : 102 });
    note(640, 800, 'portraits: oval and round');
    subtitle(this, "Through Alfred's room. Break it in!", { name: 'John, from the passage', portrait: FACES[0] });
  }

  /** A phone: the parts grow by K, so fewer of them here; buttons, chips and the close button are on the window page. */
  phonePage(note: (x: number, y: number, s: string) => Phaser.GameObjects.Text) {
    bubble(this, 40, 250, 'Up I go. A brown bottle behind the jug, and it smells bitter.', {
      steps: [{ label: 'Jump up', state: 'done' }, { label: 'Sniff', state: 'now' }, { label: 'Look', state: 'next' }],
    });
    doorTag(this, 1600, 380, "Alfred's room", () => undefined);
    doorTag(this, 1600, 560, 'Bolted', () => undefined, { locked: true });
    clueGlow(this, 1740, 800, 110, 140, 'strong');
    note(40, 215, 'phone sizes: bubble, door tags, glow, subtitle (buttons and chips: ?uitest=window)');
    subtitle(this, "Through Alfred's room. Break it in!", { name: 'John, from the passage', portrait: FACES[0] });
  }

  /**
   * Stage 8 parts (lane L5), with the mock-up's words: ?uitest=notice (a notice card, the cat's subtitle with its face; the
   * open menu above has Hint glowing), notices (round 9: keys, letter, act 4), steps (the quick instructions, forced).
   */
  stage8Page(page: string, pub: PublicContent) {
    if (page === 'notice') {
      notify(this, 'A board creaks overhead.');
      notify(this, "Emily's bedroom is unlocked.", { icon: 'key' });
      subtitle(this, 'Poirot taps the desk twice.', { portrait: faceFile('cat') });
      return;
    }
    if (page === 'notices') { // round 9 (D1, D4): what Poirot now holds, and the act 4 notice
      notify(this, t("Poirot has John's keys."), { icon: 'key' });
      notify(this, t("Poirot has Evie's letter."), { icon: 'key' });
      notify(this, t('Poirot is ready to hear your case. Open Solve when you are.'), { icon: 'clock', priority: 'act' });
      return;
    }
    const steps = [
      { text: 'Click a spot and the cat goes there.', at: { x: 1269 - 40, y: 505 - 50, w: 80, h: 100 } },
      { text: 'When Poirot is with you, click a person and he talks to them.', at: { x: 640, y: 560 } },
      { text: 'Click Crumpet to meow, and Poirot comes.', at: { x: 420, y: 900 } },
      { text: 'Hint asks Poirot. The notebook keeps what you found.', at: { x: 1920 - 16 - 150, y: 16, w: 150, h: 52 } },
    ];
    void showSteps(this, steps, { force: true });
  }

  /** The window over the room, with a title, buttons, chips and portraits on its paper. */
  windowPage(note: (x: number, y: number, s: string) => Phaser.GameObjects.Text) {
    const win = openWindow(this, { title: 'Make your case', onClose: () => note(860, 520, 'closed (reload to open it again)') });
    const { paper, root } = win;
    root.add(this.add.text(paper.x + px(30), paper.y + px(66), 'Answer three questions. Poirot will tell you how close you came, then the whole story.', { fontFamily: SERIF, fontSize: px(15), color: '#5c4d40', wordWrap: { width: paper.w - px(60) } }));
    const by = paper.y + paper.h - px(30) - px(23);
    const go = button(this, 0, by, t('Tell Poirot'), () => undefined, { kind: 'primary' });
    go.setX(paper.x + paper.w - px(30) - go.getBounds().width / 2);
    const no = button(this, 0, by, 'Not yet', () => undefined);
    no.setX(go.x - go.getBounds().width / 2 - px(14) - no.getBounds().width / 2);
    root.add([go, no]);
    let x = paper.x + px(30);
    for (const s of ["Emily's bedroom", 'Dorcas']) { const c = chip(this, x, paper.y + px(110), s); root.add(c); x += c.width + px(8); }
    for (const [i, f] of FACES.entries()) root.add(portrait(this, paper.x + px(30) + px(35) + i * px(90), paper.y + px(200), f, { w: px(70), h: px(70) }));
  }
}
