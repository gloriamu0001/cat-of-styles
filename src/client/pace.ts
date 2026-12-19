import type * as Phaser from 'phaser';
import type { PublicContent } from '../shared/content.ts';
import { creakDue, waiting } from '../shared/engine.ts';
import { latestState } from './api.ts';
import { glowReset, glowTick } from './glow.ts';
import { PLAY_SCENES } from './panels/model.ts';
import { sound } from './scenes/Event.ts';
import { allPlayed } from './panels/notebookModel.ts';

/** The scenes of a night in progress. Each has a `busy` flag that is true while a card or prompt is up. An open panel pauses them, so the clock waits. */
const PLAY = PLAY_SCENES;
type Play = Phaser.Scene & { busy: boolean };

/**
 * The game clock, outside the scenes so that a scene restart never resets it. Once a second, while a night is on
 * screen and not over: the waiting call's sound every 20 seconds. Acts open only on their clues (R6), so nothing is
 * sent to the engine. Nothing is said unasked: 3 minutes with no new notebook entry light the Hint button (glow.ts).
 */
export function startClock(game: Phaser.Game, pub: PublicContent) {
  let lastCreak = Date.now();
  const found = { count: -1 }; // a panel pauses the play scene, so its time does not count toward the glow
  setInterval(() => {
    const scene = game.scene.getScenes(true).find((x) => PLAY.includes(x.sys.settings.key)) as Play | undefined;
    const s = latestState();
    if (!scene || !s) return; // title or opening: no night on screen
    const now = Date.now();
    if (s.notebook.length !== found.count) {
      found.count = s.notebook.length;
      glowReset();
    } else glowTick();
    if (creakDue(pub, s, now, lastCreak)) {
      lastCreak = now;
      sound(waiting(pub, s)?.call?.sound, true);
    }
    if (!scene.busy) allPlayed(); // idle: everything added has played
  }, 1000);
}
