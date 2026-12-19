// Which state the cat is in, from how it moves and what it was told to do. Pure: no Phaser, so tests can drive it.
import type { Ability } from '../../shared/content.ts';
import type { Step } from '../movement.ts';

export type CatState = 'stand' | 'idle' | 'walk' | 'crawl' | 'jump' | 'land' | 'sniff' | 'sit' | 'sleep' | 'meow' | 'paw';

/** What the walker reports each frame. `air` is the jump's progress (0 while it crouches) while it is off the ground. */
export interface Drive { moving: boolean; low: boolean; air?: number }

/** Still this long, the cat idles; then it sits; then it sleeps (ms, spec §8.2). Before that it stands. */
export const IDLE_AFTER = 8000;
export const SIT_AFTER = 25000;
export const SLEEP_AFTER = 60000;
export const LAND_MS = 260;
/** How long each action plays (ms). */
export const SHOT_MS: Partial<Record<CatState, number>> = { sniff: 1400, meow: 800, paw: 1100, jump: 750, crawl: 1300 };
/** The state each room action plays. Look and Listen play nothing new. */
export const ABILITY_STATE: Partial<Record<Ability, CatState>> = {
  sniff: 'sniff', lick: 'sniff', jump: 'jump', squeeze: 'crawl', paw: 'paw', knock: 'paw', poirot: 'meow',
};

/**
 * One animation per thing the cat does (plan 2.3): the approach steps to walk, and the state each ability plays (undefined: none).
 * A jump onto a ledge is the "Jump up"; an approach's sniff, paw or crawl at the end is dropped when an ability plays its own.
 */
export function oneAnimation(steps: Step[], abilities: Ability[]): { steps: Step[]; shots: (CatState | undefined)[] } {
  const last = steps.at(-1);
  const jumped = last?.kind === 'jump';
  const shots = abilities.map((a) => (jumped && ABILITY_STATE[a] === 'jump' ? undefined : ABILITY_STATE[a]));
  const drop = !!last && last.kind !== 'walk' && last.kind !== 'jump' && shots.some(Boolean);
  return { steps: drop ? steps.slice(0, -1) : steps, shots };
}

export class Mood {
  private still = 0;
  private air = false;
  private land = 0;
  private shot?: { state: CatState; left: number; total: number };
  private talking?: number; // ms into the meow loop while the cat talks

  /** A click: the rest timer starts again, so a sleeping cat stands. */
  wake() { this.still = 0; }

  /** While on, a still cat meows in a loop and does not rest. */
  talk(on: boolean) { this.talking = on ? 0 : undefined; }

  /** Plays an action once (a state in SHOT_MS); it wakes the cat. */
  act(state: CatState) {
    const total = SHOT_MS[state];
    if (!total) return;
    this.shot = { state, left: total, total };
    this.still = 0;
  }

  /** One frame of `ms`. `p` is the progress (0 to 1) of a jump, a landing or an action. */
  step(ms: number, d: Drive): { state: CatState; p: number } {
    if (d.air !== undefined) {
      this.air = true;
      this.shot = undefined;
      this.still = 0;
      return { state: 'jump', p: d.air };
    }
    if (this.air) { this.air = false; this.land = LAND_MS; }
    if (this.land > 0) {
      const p = 1 - this.land / LAND_MS;
      this.land -= ms;
      return { state: 'land', p };
    }
    if (d.moving) {
      this.shot = undefined;
      this.still = 0;
      return { state: d.low ? 'crawl' : 'walk', p: 0 };
    }
    if (this.shot) {
      this.shot.left -= ms;
      if (this.shot.left > 0) return { state: this.shot.state, p: 1 - this.shot.left / this.shot.total };
      this.shot = undefined;
    }
    if (this.talking !== undefined) {
      this.still = 0;
      this.talking += ms;
      const loop = SHOT_MS.meow!;
      return { state: 'meow', p: (this.talking % loop) / loop };
    }
    if (d.low) return { state: 'crawl', p: 0 };
    this.still += ms;
    return { state: this.still < IDLE_AFTER ? 'stand' : this.still < SIT_AFTER ? 'idle' : this.still < SLEEP_AFTER ? 'sit' : 'sleep', p: 0 };
  }
}
