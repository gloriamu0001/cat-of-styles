// Poirot's hint (spec: Hint; board Hint): he says it in a bubble when he stands in the room (a subtitle with his portrait
// when he does not); the first is gentle. While a clearer level is left (soft, firm, reason), "Clearer hint? Yes / No"
// follows on its own row under his words inside his bubble or subtitle (stage 5b, board 14; stage 5c, F7): Yes gives the next, No or going on closes it, so
// ignoring it never holds the game. A hint past its soft level points at a thing: `pointedAt` (panels/model.ts) names it,
// and the room glows it steadily.
import * as Phaser from 'phaser';
import type { GameState, PublicContent } from '../../shared/content.ts';
import { clearerLeft, hintPlan } from '../../shared/engine.ts';
import { act, getState, type Reply } from '../api.ts';
import { glowReset } from '../glow.ts';
import { fontFor, getLanguage, t } from '../i18n.ts';
import { hintCue } from '../panels/model.ts';
import { Room } from '../scenes/Room.ts';
import { redraw, tell } from '../scenes/roomFlow.ts';
import { noticeText } from '../roomScreen.ts';
import { notify } from './Notice.ts';
import { playCues } from './CuePlayer.ts';
import { button } from './Button.ts';
import { K, PALETTE, px, UI } from './styles.ts';

const PHONE = K > 1;

/**
 * Poirot's hint, asked for (Hint button, a click on Poirot): his next hint from hints.json, soft, firm, then its reason;
 * with nothing stuck, "Continue, mon chat". A real hint is recorded first; undefined when that fails or nothing is stuck.
 * `clearer(out)` returning a function adds "Clearer hint? Yes / No"; Yes calls it and closes the words. The words stay
 * until the player goes on.
 */
export async function hint(scene: Phaser.Scene, pub: PublicContent, state: GameState, clearer?: (out: Reply) => (() => void) | undefined): Promise<Reply | undefined> {
  const cue = hintCue(pub, state);
  const out = cue.id === 'hint-none' ? undefined : await act({ type: 'hint' }).catch(() => undefined);
  if (!out && cue.id !== 'hint-none') return;
  const yes = out && clearer?.(out);
  let close = () => {};
  const until = new Promise<void>((done) => { close = done; });
  // × or a click anywhere outside closes his words (review fix M5).
  await playCues(scene, pub, [cue], yes ? { until, closeX: true, tail: () => clearerAsk(scene, () => { yes(); close(); }, close) } : { closeX: true });
  return out;
}

/**
 * "Clearer hint?" with Yes (filled) and No as real buttons (stage 5c, F7): the words at the line's size, buttons 124 by 56
 * with 28 px text. A phone draws them smaller (stage 5d, item 2): 32 CSS px tall, the phone text size, as wide as the wider
 * label with the button's padding and at least the touch size; Button keeps each touch zone UI.touch (44 CSS px) tall.
 * The speech puts it on its own row under the line. Its left edge at x 0, centred on y 0, its size set.
 */
export function clearerAsk(scene: Phaser.Scene, onYes: () => void, onNo: () => void): Phaser.GameObjects.Container {
  const font = fontFor(getLanguage()), gap = px(12);
  const labelW = (s: string) => { const p = scene.make.text({ text: s, style: { fontFamily: font, fontSize: PHONE ? UI.text : 28 } }, false); const w = p.width; p.destroy(); return w; };
  const bw = PHONE ? Math.max(UI.touch, Math.ceil(Math.max(labelW(t('Yes')), labelW(t('No'))) + 2 * px(24))) : 124;
  const bh = PHONE ? Math.ceil((UI.touch * 32) / 44) : 56; // UI.touch is 44 CSS px on a phone
  const ask = scene.add.text(0, 0, t('Clearer hint?'), { fontFamily: font, fontSize: PHONE ? UI.text : 30, color: PALETTE.giltLight }).setOrigin(0, 0.5);
  const yes = button(scene, ask.width + gap + bw / 2, 0, t('Yes'), onYes, { kind: 'primary', width: bw, height: bh, fontSize: PHONE ? UI.text : 28 });
  const no = button(scene, yes.x + bw / 2 + gap + bw / 2, 0, t('No'), onNo, { width: bw, height: bh, fontSize: PHONE ? UI.text : 28 });
  return scene.add.container(0, 0, [ask, yes, no]).setSize(no.x + bw / 2, Math.max(ask.height, bh));
}

/**
 * "Ask Poirot" from anywhere (the menu, a click on Poirot): his next hint and what it set off; while that hint has a
 * clearer level left, its Yes plays the next; then the scene redraws (and glows what the hint points at). Asking puts out
 * the hint dot on the menu. Poirot hints only where he stands (decision 15, engine hintPlan): away, the cat meows and he
 * comes first (`call:hint`); busy, the busy notice shows and the hint waits.
 */
export async function askPoirot(scene: Phaser.Scene): Promise<void> {
  const s = scene as Phaser.Scene & { busy?: boolean };
  if (s.busy) return;
  s.busy = true;
  glowReset();
  const pub = scene.registry.get('content') as PublicContent;
  let state = (await getState().catch(() => undefined))?.state;
  const plan = state && hintPlan(pub, state, scene instanceof Room && scene.playing);
  if (typeof plan === 'string') {
    notify(scene, noticeText(pub, 'notice:busy'), { icon: 'clock', priority: 'call' });
    s.busy = false;
    return;
  }
  if (plan && plan[0].type === 'call' && scene instanceof Room) {
    if (!(await scene.call({ hint: true }))) { s.busy = false; return redraw(scene); }
    state = (await getState().catch(() => undefined))?.state;
  }
  while (state) {
    const before = state;
    let pressed = false;
    const out = await hint(scene, pub, before, (o) => (clearerLeft(pub, before, o.state) ? () => { pressed = true; } : undefined));
    if (!out) break;
    await tell(scene, pub, out);
    if (!pressed) break;
    state = out.state;
  }
  redraw(scene);
}
