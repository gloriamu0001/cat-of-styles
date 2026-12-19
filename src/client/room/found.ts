// A new find (review fix M4, 2026-12-18; replaces stage 5c's F5 page): the standard notice card, top centre, with the
// book icon and one line, "New find: <name>. Added to Evidence." It takes no click (a click on it reaches the room), it
// does not dim the room and it fades by itself after about 2 seconds; the folded menu gets its dot meanwhile. The dot
// goes out when the notebook opens (scenes/Hud.ts). Nothing waits for it.
import type * as Phaser from 'phaser';
import type { GameState, PublicContent } from '../../shared/content.ts';
import { cardContent } from '../cueRun.ts';
import { t } from '../i18n.ts';
import { FIND_MS, notify } from '../ui/Notice.ts';
import { catAt } from './cat.ts';

let dot = false;
/** Whether the folded menu shows the dot for a find not seen in the notebook yet. */
export const findDot = (): boolean => dot;
/** The notebook opened: the dot goes out. */
export const findsSeen = (): void => { dot = false; };

/** The new find's notice text, in the player's language. */
export const findText = (title: string): string => t('New find: {name}. Added to Evidence.').replace('{name}', t(title));

/** Announces the new find `id` in a room scene: the menu dot, and the passive notice when a cat stands there. Never waits. */
export async function newFind(scene: Phaser.Scene, pub: PublicContent, state: GameState, id: string): Promise<void> {
  if (!pub.evidence.some((e) => e.id === id)) return;
  dot = true;
  if (!catAt(scene) || !scene.sys.isActive()) return; // no room on screen: the dot alone
  notify(scene, findText(cardContent(pub, state, id).title), { icon: 'book', priority: 'room', ms: FIND_MS, passive: true });
}
