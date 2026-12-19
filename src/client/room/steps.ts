// The cat's step row (step 5.5; spec "Speech", "One click does everything"): while the cat runs a click's steps, a
// bubble beside it names the thing and lists the steps (Jump up, Sniff, Look), the current one in ivory and the rest
// faded. It follows the cat and goes when the steps end or stop. The bubble is Bubble.ts's, with its `steps` option.
import * as Phaser from 'phaser';
import type { Ability } from '../../shared/content.ts';
import type { Step } from '../movement.ts';
import { t } from '../i18n.ts';
import { bubble, type StepState } from '../ui/Bubble.ts';
import { px } from '../ui/styles.ts';
import { PAGE_DEPTH } from './camera.ts';
import { catAt } from './cat.ts';

/** What each approach step and each ability is called in the row, in the player's language. */
const approach = (): Partial<Record<Step['kind'], string>> => ({ jump: t('Jump up'), crawl: t('Squeeze under'), sniff: t('Sniff'), paw: t('Paw at') });
const ability = (): Record<Ability, string> => ({
  inspect: t('Look'), sniff: t('Sniff'), jump: t('Jump up'), squeeze: t('Squeeze under'), paw: t('Paw at'), knock: t('Knock over'),
  listen: t('Listen'), poirot: t('Fetch Poirot'), lick: t('Lick'),
});

/** The row's labels for a walk's `steps` and the item's `abilities`, in order; a step said twice in a row shows once. */
export function stepLabels(steps: Step[], abilities: Ability[]): string[] {
  const a = approach(), b = ability();
  const all = [...steps.flatMap((s) => (a[s.kind] ? [a[s.kind]!] : [])), ...abilities.map((x) => b[x])];
  return all.filter((l, i) => l !== all[i - 1]);
}

/** The label of one approach step or ability (undefined for a plain walk). */
export const stepLabel = (s: Step['kind'] | Ability | undefined): string | undefined => (s ? approach()[s as Step['kind']] ?? ability()[s as Ability] : undefined);

/** Each label's state when `now` is current (-1: none started yet). */
export const stepStates = (n: number, now: number): StepState[] => Array.from({ length: n }, (_, i) => (i < now ? 'done' : i === now ? 'now' : 'next'));

interface Row { labels: string[]; now: number; text: string; shown?: Phaser.GameObjects.Container; follow: () => void }
const rows = new WeakMap<Phaser.Scene, Row>();

/** Just under the cards and windows, over the room. */
const DEPTH = PAGE_DEPTH + 9;

function draw(scene: Phaser.Scene, row: Row) {
  row.shown?.destroy();
  const steps = row.labels.map((l, i) => ({ label: l, state: stepStates(row.labels.length, row.now)[i] }));
  // The frame wraps its words (rule 5): drawn at the full width, then again as wide as its widest line needs.
  const full = bubble(scene, 0, 0, row.text, { steps });
  const used = Math.max(...full.list.flatMap((o) => (o instanceof Phaser.GameObjects.Text ? [o.x + o.width] : [])));
  full.destroy();
  row.shown = bubble(scene, 0, 0, row.text, { steps, width: Math.min(full.width, Math.ceil(used + px(18))) }).setDepth(DEPTH);
  row.follow();
}

/** Starts a row over the cat in `scene` (it replaces the last one). Nothing when there are no steps to show. */
export function stepRow(scene: Phaser.Scene, text: string, labels: string[]): void {
  stepsEnd(scene);
  if (!labels.length) return;
  const row: Row = {
    labels, now: -1, text,
    follow: () => { // above the cat's head, a little to its side, kept on the page and clear of the menu
      const head = catAt(scene), b = row.shown;
      if (!head || !b) return void b?.setVisible(false);
      b.setVisible(true).setPosition(
        Phaser.Math.Clamp(head.x - b.width / 2, 16, 1920 - b.width - 16),
        Phaser.Math.Clamp(head.y - b.height - px(16), px(110), 1080 - b.height - 16),
      );
    },
  };
  rows.set(scene, row);
  draw(scene, row);
  scene.events.on(Phaser.Scenes.Events.UPDATE, row.follow);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => stepsEnd(scene));
}

/** The step called `label` is the current one now (earlier ones are done). Nothing when the row has no such step left. */
export function stepTo(scene: Phaser.Scene, label: string | undefined): void {
  const row = rows.get(scene);
  if (!row || !label) return;
  const i = row.labels.indexOf(label, Math.max(row.now, 0));
  if (i < 0 || i === row.now) return;
  row.now = i;
  draw(scene, row);
}

/** The steps are over (or stopped): the row goes. */
export function stepsEnd(scene: Phaser.Scene): void {
  const row = rows.get(scene);
  if (!row) return;
  rows.delete(scene);
  scene.events.off(Phaser.Scenes.Events.UPDATE, row.follow);
  row.shown?.destroy();
}
