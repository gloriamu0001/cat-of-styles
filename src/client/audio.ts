import type { PublicContent } from '../shared/content.ts';
import type { HintLevel } from '../shared/engine.ts';
import { duck } from './music.ts';
import { pooledAudio } from './platform.ts';
import { voiceUrl } from './voiceCache.ts';

// One voice file at a time. A missing, broken or refused file is not an error: the caller shows the words instead.

const LOAD_MS = 4000; // a file that has not answered by then is treated as missing, so nothing waits for it
/** Voices play this much faster, pitch kept (realignment 1): the recordings are slow, and captions keep pace. */
export const VOICE_RATE = 1.2;

/** `seconds`: how long it plays, at VOICE_RATE. */
export interface Playing { seconds: number; ended: Promise<void>; pause(): void; resume(): void; stop(): void }

/** Plays one file under assets/. Resolves undefined when the file is missing, cannot load, or the browser refuses to play it. */
export async function voice(file: string, exists: (f: string) => boolean, makeAudio = (src: string) => pooledAudio(src)): Promise<Playing | undefined> {
  if (!exists(file)) return undefined;
  const audio = makeAudio(voiceUrl(file));
  const loaded = await new Promise<boolean>((resolve) => {
    const late = setTimeout(() => resolve(false), LOAD_MS); // a late answer finds this promise settled: the file never plays
    audio.addEventListener('loadedmetadata', () => { clearTimeout(late); resolve(true); }, { once: true });
    audio.addEventListener('error', () => { clearTimeout(late); resolve(false); }, { once: true });
  });
  if (!loaded || !Number.isFinite(audio.duration)) return undefined;
  let over = false; // ended or stopped: pause and resume do nothing, so a finished voice never starts again
  let end = () => {};
  let unduck = () => {}; // the background music dips while this voice plays (music.ts)
  const ended = new Promise<void>((resolve) => { end = () => { over = true; unduck(); resolve(); }; });
  audio.addEventListener('ended', () => end(), { once: true });
  // Set after load: a new src resets playbackRate to the default, and a pooled element is reused.
  audio.preservesPitch = true;
  audio.playbackRate = VOICE_RATE;
  unduck = duck();
  // A pooled element taken by a newer sound while this line still played: the dip ends with it.
  audio.addEventListener('emptied', () => unduck(), { once: true });
  try {
    await audio.play();
  } catch {
    unduck();
    return undefined;
  }
  return {
    seconds: audio.duration / VOICE_RATE, // real playing time, so every hold and tween fits the faster voice
    ended,
    pause: () => { if (!over) { audio.pause(); unduck(); } },
    resume: () => { if (!over) { unduck = duck(); audio.play().catch(end); } }, // refused now: count it as ended, so nobody waits for it
    stop: () => { audio.pause(); end(); },
  };
}

/** Every sound file under assets/ that the content plays: the events' and cues' sounds. */
export function soundFiles(pub: PublicContent): string[] {
  const events = Object.values(pub.events).flatMap((e) => [e.call?.sound, ...e.steps.map((s) => s.sound)]);
  const cues = Object.values(pub.cues).flat().map((c) => c.sound);
  return [...new Set([...events, ...cues].filter((f): f is string => !!f))];
}

/** Poirot's voice for one hint level, as the voice tool names it (`voiced` in shared/cues.ts). */
export const hintVoice = (id: string, level: HintLevel) => `voices/${id}-${level}.mp3`;
