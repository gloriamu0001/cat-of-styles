// The drawn cat's sheet list and which frame to show. Pure: no Phaser, so tests can drive it.
import type { CatState } from './mood.ts';

/** One state's sheet: `frames` pictures of w by h in a grid, the ground at each frame's bottom edge. */
export interface Sheet { file: string; frames: number; w: number; h: number; fps: number; loop: boolean }
export interface Anim { faces: 1 | -1; states: Partial<Record<CatState | Heading, Sheet>> }

/** Which walk sheet a step plays: the side walk, or the cat walking toward the camera (down the screen) or away (up it). */
export type Heading = 'walk' | 'toward' | 'away';
/** A step at least this many times longer down or up the screen than across it walks toward or away; diagonals walk side on. */
export const DEPTH_RATIO = 2;

/** The walk sheet for a step of (dx, dy) screen pixels, y down. */
export function headingOf(dx: number, dy: number): Heading {
  if (dy === 0 || Math.abs(dy) < DEPTH_RATIO * Math.abs(dx)) return 'walk';
  return dy > 0 ? 'toward' : 'away';
}

/** The frame of a sheet to show: by steps walked (`phase`), by an action's progress (`p`), or on the clock (`t`, ms). */
export function frameOf(s: Sheet, by: 'steps' | 'progress' | 'clock' | 'hold', k: { phase: number; p: number; t: number }): number {
  const last = s.frames - 1;
  if (by === 'hold') return 0;
  if (by === 'steps') return Math.floor((((k.phase % 1) + 1) % 1) * s.frames) % s.frames;
  if (by === 'progress') return Math.min(last, Math.floor(k.p * s.frames));
  const n = Math.floor((k.t / 1000) * s.fps);
  return s.loop ? n % s.frames : Math.min(last, n); // a one-shot clip (sitting down) stops on its last frame
}

