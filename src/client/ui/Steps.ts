// The quick instructions (stage 8, decision 14): a few short steps over the first room, each a card with a gilt arrow to
// a real control or spot. A click (a tap) goes on, Skip (bottom right) or Esc ends them all. Shown once (the one-off flag
// 'steps' in prefs.ts); Settings' "Show the steps again" forgets the flag and asks for them again (STEPS_AGAIN).
// While the steps are up the scene is busy and one full-page zone takes the clicks; when they end, everything they drew
// is destroyed, so no invisible layer is left over the free room (the first-tap bug of lane L1).
import * as Phaser from 'phaser';
import { fontFor, getLanguage, t } from '../i18n.ts';
import { centredIn } from '../room/camera.ts';
import { firstTime, forgetFirstTime } from '../prefs.ts';
import { skipButton } from './icons.ts';
import { box, paint } from './paint.ts';
import { hex, K, PALETTE, px, UI } from './styles.ts';

/** Where a step points: a point, or a box (a control) when `w` and `h` are given, in page coordinates (1920 by 1080). */
export interface StepTarget { x: number; y: number; w?: number; h?: number }
/** `at` may be a function, asked when the step shows (a figure still loading when the steps begin). */
/**
 * `at` may be a function, asked when the step shows (a figure still loading when the steps begin). `through`: a click on
 * the target itself ends the steps and reaches the control (the Menu step opens the menu with one click, review fix S8).
 */
export interface Step { text: string; at: StepTarget | (() => StepTarget); through?: boolean }

export const STEPS_FLAG = 'steps';
/** The game event Settings sends after "Show the steps again"; the room listens and shows its steps (forced). */
export const STEPS_AGAIN = 'steps:again';

type Point = { x: number; y: number };
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/**
 * Where a w by h card goes for `at`: below the target when it sits in the top half of the page, else above it, a gap
 * away, centred on it and kept `margin` inside the page. The arrow runs from the card's near edge (its middle, moved
 * toward the target) to the target's near edge.
 */
export function stepLayout(at: StepTarget, w: number, h: number, gap = 90, margin = 24): { card: Point; from: Point; to: Point } {
  const tw = at.w ?? 0, th = at.h ?? 0;
  const below = at.y + th / 2 < 540;
  const y = below ? at.y + th + gap : at.y - gap - h;
  const card = { x: clamp(at.x + tw / 2 - w / 2, margin, 1920 - margin - w), y: clamp(y, margin, 1080 - margin - h) };
  const tx = at.x + tw / 2;
  const from = { x: clamp(tx, card.x + 24, card.x + w - 24), y: below ? card.y : card.y + h };
  const to = { x: tx, y: below ? at.y + th + 10 : at.y - 10 };
  return { card, from, to };
}

/** True when the steps should show now: the first time, unless `force` (Settings asked for them again). */
export const stepsDue = (force = false): boolean => force || firstTime(STEPS_FLAG);

/** Settings, "Show the steps again": the flag is forgotten and the room is asked to show them. */
export function showStepsAgain(game: Phaser.Game): void {
  forgetFirstTime(STEPS_FLAG);
  game.events.emit(STEPS_AGAIN);
}

const PHONE = K > 1;
/** Where each step pointed when it was drawn (a function target is asked once). */
const spotOf = new WeakMap<Step, StepTarget>();

/** The scene the steps are drawn in: the menu's (Hud) while it is up, so the room's camera never moves them; else `scene`. */
const target = (scene: Phaser.Scene): Phaser.Scene => {
  const hud = scene.scene.get('Hud');
  return hud?.sys.isActive() ? hud : scene;
};

/**
 * Shows `steps` (their texts in the player's language) over `scene`, once per player unless `force`. Resolves when the
 * last one is clicked past or Skip ends them. A free scene is busy meanwhile, so no click walks the cat under them.
 */
export async function showSteps(scene: Phaser.Scene, steps: Step[], opts: { force?: boolean } = {}): Promise<void> {
  if (!steps.length || !stepsDue(opts.force)) return;
  const owner = scene as Phaser.Scene & { busy?: boolean };
  const took = 'busy' in owner && !owner.busy;
  if (took) owner.busy = true;
  const on = target(scene);
  const font = fontFor(getLanguage());
  const shift = centredIn(on); // the targets and Skip are on the centred page, the menu's page is in the corner
  const layer = on.add.container(shift.x, shift.y).setDepth(1001);
  // The click catcher: the whole canvas (a tall phone's too), only while the steps are up.
  const catcher = on.add.zone(-2 * 1920, -4 * 1080, 5 * 1920, 9 * 1080).setOrigin(0).setInteractive({ useHandCursor: true });
  let done = () => {};
  const finished = new Promise<void>((r) => { done = r; });
  let i = -1, over = false;
  const end = () => {
    if (over) return;
    over = true;
    on.input.keyboard?.off('keydown-ESC', end);
    on.input.keyboard?.off('keydown-ENTER', next);
    on.input.keyboard?.off('keydown-SPACE', next);
    on.events.off(Phaser.Scenes.Events.SHUTDOWN, end);
    catcher.destroy();
    layer.destroy(); // Skip and the card with it
    if (took) owner.busy = false;
    done();
  };
  const card = on.add.container(0, 0);
  const next = () => {
    if (over) return;
    if (++i >= steps.length) return end();
    card.removeAll(true);
    drawStep(on, card, steps[i], i, steps.length, font);
  };
  catcher.on('pointerup', next);
  // A press on a `through` step's target: the steps go at once, so its release lands on the control under it.
  catcher.on('pointerdown', (p: Phaser.Input.Pointer) => {
    const st = steps[i], at = st && (typeof st.at === 'function' ? spotOf.get(st) : st.at);
    if (!st?.through || !at?.w || !at.h) return;
    const x = p.worldX - shift.x, y = p.worldY - shift.y;
    if (x >= at.x - 8 && x <= at.x + at.w + 8 && y >= at.y - 8 && y <= at.y + at.h + 8) end();
  });
  layer.add([catcher, card, skipButton(on, end)]);
  on.input.keyboard?.on('keydown-ESC', end);
  on.input.keyboard?.on('keydown-ENTER', next);
  on.input.keyboard?.on('keydown-SPACE', next);
  on.events.once(Phaser.Scenes.Events.SHUTDOWN, end); // a scene that goes away must not hang its caller
  next();
  return finished;
}

/** One step into `card`: a ring on the target, the green card with its text and "n of 4", and the gilt arrow. */
function drawStep(scene: Phaser.Scene, card: Phaser.GameObjects.Container, step: Step, i: number, n: number, font: string) {
  const pad = PHONE ? px(12) : px(18), maxW = PHONE ? 820 : px(430);
  const text = scene.add.text(pad, pad, step.text, {
    fontFamily: font, fontSize: PHONE ? UI.text : px(18), color: PALETTE.ivory, lineSpacing: px(4), wordWrap: { width: maxW - 2 * pad, useAdvancedWrap: true },
  });
  const count = scene.add.text(pad, 0, t('{page} of {pages}').replace('{page}', String(i + 1)).replace('{pages}', String(n)), {
    fontFamily: font, fontSize: PHONE ? UI.label : px(14), color: PALETTE.giltLight,
  });
  const w = Math.ceil(Math.max(text.width, count.width) + 2 * pad), h = Math.ceil(pad + text.height + px(8) + count.height + pad * 0.8);
  count.setY(pad + text.height + px(8));
  const m = 20;
  const plate = scene.add.image(-m, -m, paint(scene, `ui:step:${w}x${h}`, w + 2 * m, h + 2 * m, (c) => {
    c.save();
    c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 16; c.shadowOffsetY = 5;
    c.fillStyle = 'rgba(31,59,45,.95)';
    box(c, m, m, w, h, 6).fill();
    c.restore();
    c.lineWidth = 1.5; c.strokeStyle = PALETTE.gilt;
    box(c, m + 0.75, m + 0.75, w - 1.5, h - 1.5, 6).stroke();
  })).setOrigin(0);
  const spot = typeof step.at === 'function' ? step.at() : step.at;
  spotOf.set(step, spot);
  const { card: at, from, to } = stepLayout(spot, w, h, PHONE ? 60 : px(64), PHONE ? 16 : 24);
  const gilt = hex(PALETTE.giltLight);
  const g = scene.add.graphics();
  // The target: a gilt ring round the control, or round the spot.
  const { x, y, w: tw = 0, h: th = 0 } = spot;
  g.lineStyle(3, gilt, 0.95);
  if (tw && th) g.strokeRoundedRect(x - 6, y - 6, tw + 12, th + 12, 8); else g.strokeCircle(x, y, PHONE ? 34 : px(24));
  // The arrow: a line from the card to the target, a head at the target's end.
  g.lineStyle(3, gilt, 1).lineBetween(from.x, from.y, to.x, to.y);
  const a = Math.atan2(to.y - from.y, to.x - from.x), head = PHONE ? 22 : px(14);
  g.fillStyle(gilt, 1).fillTriangle(to.x, to.y, to.x - head * Math.cos(a - 0.45), to.y - head * Math.sin(a - 0.45), to.x - head * Math.cos(a + 0.45), to.y - head * Math.sin(a + 0.45));
  const body = scene.add.container(at.x, at.y, [plate, text, count]);
  card.add([g, body]);
}
