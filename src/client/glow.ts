// The hint glow (stage 8, decision 11): the game clock (pace.ts) counts the seconds of play since the last find; the menu (Hud) reads `hintGlow`.

const GLOW_SECONDS = 3 * 60;
let quiet = 0; // seconds of play with no new find and no hint asked

/** True after 3 minutes of play with no new find: the Hint button glows. No dot, no pulse, no sound, nothing said. */
export function hintGlow(): boolean {
  return quiet >= GLOW_SECONDS;
}

/** One more second of play with nothing new (the game clock calls it once a second while a night is on screen). */
export function glowTick(): void {
  quiet++;
}

/** A new find or a hint asked: the glow goes out and the 3 minutes start again. */
export function glowReset(): void {
  quiet = 0;
}
