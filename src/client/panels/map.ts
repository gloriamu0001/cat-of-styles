import type * as Phaser from 'phaser';
import type { GameState, PublicContent } from '../../shared/content.ts';
import { t } from '../i18n.ts';
import { touchWords } from '../platform.ts';
import { closePanel, type Panel } from '../scenes/Panel.ts';
import type { Room } from '../scenes/Room.ts';
import { drawKey, drawPlan } from '../ui/FloorPlan.ts';
import { K, UI, px } from '../ui/styles.ts';
import { mapTrip } from './model.ts';

/**
 * The Map window (spec: Map; board Map). From a room, a click on an open room travels there (spec 7.3): at once over a
 * free room. Over a list or scene that keeps the room busy, or any other scene, the Map is for looking only (Gloria,
 * 2026-12-18: no "I go there when this ends"). No face calls or talks (stage 8, 9b): the map shows where everyone is.
 */
export function draw(scene: Phaser.Scene, pub: PublicContent, state: GameState, _arg?: string): void {
  const game = scene.game;
  const room = () => game.scene.getScene('Room') as Room;
  const panel = scene as Panel;
  const trip = mapTrip(panel.from, panel.wasBusy);
  const now = (area: string) => { closePanel(game); void room().travel(area); };
  const win = panel.win, title = win.title!;
  if (K > 1) title.setFontSize(UI.title); // the window's 32 board px is too wide for the map's corner on a phone
  const help = trip ? touchWords(t('Click a room and I walk there.')) : undefined;
  const key = drawKey(scene, win.root, title.x, title.y + title.height + px(8), help); // first: a phone's left-margin names go under it
  drawPlan(scene, win.root, pub, state, trip ? { travel: now } : { why: t('Not just now: let this finish first.') }, key.bottom);
  win.root.bringToTop(key.box).bringToTop(title); // over the painting
}
