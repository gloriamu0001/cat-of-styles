import * as Phaser from 'phaser';
import type { GameState, PublicContent } from '../../shared/content.ts';
import { eventCues } from '../../shared/cues.ts';
import { route } from '../../shared/engine.ts';
import { act, type Reply } from '../api.ts';
import { has, url } from '../assets.ts';
import { pooledAudio } from '../platform.ts';
import { playCues } from '../ui/CuePlayer.ts';

/** Plays a sound file and returns it, so a caller can stop it. A missing one plays as its text only; a missing call sound is a short low tone, so the room still hears it. */
export function sound(file: string | undefined, toneIfMissing = false): HTMLAudioElement | undefined {
  if (file && has(file)) {
    const audio = pooledAudio(url(file));
    void audio.play().catch(() => undefined);
    return audio;
  }
  if (!toneIfMissing) return;
  // A made-up creak, so the room still hears the call if its sound file is missing.
  const ctx = new AudioContext();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(140, ctx.currentTime);
  osc.frequency.linearRampToValueAtTime(70, ctx.currentTime + 0.5);
  gain.gain.value = 0.15;
  osc.connect(gain).connect(ctx.destination);
  osc.onended = () => void ctx.close();
  osc.start();
  osc.stop(ctx.currentTime + 0.5);
}

/** The event as cues (see `eventCues`), with "Replay" and "Go on" at the end. */
export async function steps(scene: Phaser.Scene, pub: PublicContent, id: string) {
  await playCues(scene, pub, eventCues(pub, id), { replay: true });
}

/**
 * The cat walks to `area` through open rooms, one trip per room on the way; `each` runs after every trip with the state
 * before it. Returns the last reply with what every trip added and announced; `undefined` when a trip fails (the
 * server's state then decides what shows) or when already there.
 */
export async function walkTo(pub: PublicContent, s: GameState, area: string, each?: (before: GameState, out: Reply) => Promise<void>): Promise<Reply | undefined> {
  let out: Reply | undefined;
  const added: string[] = [];
  const events: string[] = [];
  for (const a of route(pub, s, area)) {
    const before: GameState = out?.state ?? s;
    out = await act({ type: 'travel', area: a }).catch(() => undefined);
    if (!out) return undefined;
    added.push(...out.added);
    events.push(...out.events);
    await each?.(before, out);
  }
  return out && { ...out, added, events };
}

/**
 * An event the server announced, played where the cat is: its steps now (EV1's sounds; EV2 once the cat is in its room).
 * A call from another room never comes here: its creak and notice sound instead, and the cat goes up itself (Room.tell).
 */
export async function stage(scene: Phaser.Scene, pub: PublicContent, _s: GameState, id: string): Promise<void> {
  await steps(scene, pub, id);
}
