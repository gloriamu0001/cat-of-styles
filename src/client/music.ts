// Background music for the game itself (after the intro): one quiet piano piece on a loop (Debussy, Rêverie, played by
// Luis Kolodin, CC BY-SA 4.0, assets/sounds/CREDITS.md). Gloria: "very light as background, do not interrupt all the
// speeches", so it plays low and dips further under every voice line (audio.ts calls duck()). Settings switches it off.
//
// One streamed <audio> element, never a pooled one (the pool hands its elements to voices). Its level goes through a
// Web Audio gain, because an iPhone ignores an element's volume; without Web Audio the element's volume is the fallback.
import { url } from './assets.ts';
import { getMusicOn } from './prefs.ts';

export const MUSIC_FILE = 'sounds/music-reverie.mp3';
/** The level under no voice, and under a voice (gain, 1 = the file as mixed). The file is mixed at -23 LUFS. */
export const LEVEL = { play: 0.22, duck: 0.06 } as const;
/** Fade times in seconds: in at the start, down when a voice starts, back up after it, out when switched off or hidden. */
export const FADE = { in: 4, duck: 0.5, unduck: 1.5, out: 1.2 } as const;
/** A voice that ends while the next one is about to start: the music waits this long before it comes back up. */
const UNDUCK_DELAY_MS = 700;

interface Level { set(to: number, seconds: number): void; now(): number }

let el: HTMLAudioElement | undefined;
let level: Level | undefined;
let wanted = false; // the game has started the music (the room is up)
let voices = 0; // voice lines playing now
let unduckTimer: ReturnType<typeof setTimeout> | undefined;

/** The element and its level control, made once. */
function setup(): HTMLAudioElement {
  if (el) return el;
  el = new Audio();
  el.loop = true;
  el.preload = 'none'; // nothing loads until the game starts it, so the title and intro do not wait for it
  const AC = window.AudioContext ?? (window as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  try {
    if (!AC) throw new Error('no Web Audio');
    const ctx = new AC();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    ctx.createMediaElementSource(el).connect(gain).connect(ctx.destination);
    level = {
      set(to, seconds) {
        if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
        const now = ctx.currentTime, g = gain.gain;
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(to, now + Math.max(0.01, seconds));
      },
      now: () => gain.gain.value,
    };
  } catch {
    const a = el;
    let timer: ReturnType<typeof setInterval> | undefined;
    a.volume = 0;
    level = {
      set(to, seconds) {
        clearInterval(timer);
        const from = a.volume, start = performance.now(), ms = Math.max(10, seconds * 1000);
        timer = setInterval(() => {
          const k = Math.min(1, (performance.now() - start) / ms);
          a.volume = from + (to - from) * k;
          if (k === 1) clearInterval(timer);
        }, 50);
      },
      now: () => a.volume,
    };
  }
  return el;
}

const target = () => (voices > 0 ? LEVEL.duck : LEVEL.play);

/** A tenth of a second of silence: what the first tap plays, so the music file is not fetched before play starts. */
const SILENT = 'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';
let unlocked = false;

/**
 * Call inside the first tap (with unlockAudio): an iPhone lets an element play later only if it played in a gesture.
 * It plays a moment of silence on the element, not the music: a music file started and then paused through the intro
 * is a download the browser cuts off (net::ERR_ABORTED in the full play run), so the file loads only in startMusic().
 */
export function unlockMusic(): void {
  if (unlocked) return;
  unlocked = true;
  const a = setup();
  level!.set(0, 0.01); // inside the tap: wakes a suspended Web Audio context
  if (a.src) return; // play has already begun (startMusic set the file)
  a.src = SILENT;
  a.play().then(() => { if (a.src === SILENT) a.pause(); }, () => undefined);
}

/** The game has begun (a room, or the reveal): the music fades in, unless Settings has it off. Again does nothing. */
export function startMusic(): void {
  wanted = true;
  if (!getMusicOn()) return;
  const a = setup();
  const file = url(MUSIC_FILE);
  if (a.src !== new URL(file, location.href).href) { a.src = file; a.preload = 'auto'; } // the first time: the silence goes, the music loads
  a.muted = false;
  level!.set(target(), FADE.in);
  if (a.paused && !document.hidden) void a.play().catch(() => undefined); // refused (no tap yet): the next start tries again
}

/** Settings switched it off: fade out, then pause. */
export function stopMusic(): void {
  if (!el || !level) return;
  const a = el;
  level.set(0, FADE.out);
  setTimeout(() => { if (!getMusicOn() || document.hidden) a.pause(); }, FADE.out * 1000 + 50);
}

/** Settings' switch: on starts it (when the game has begun), off fades it out. */
export function musicSwitched(on: boolean): void {
  if (on && wanted) startMusic();
  if (!on) stopMusic();
}

/** A voice line starts: the music dips under it. Returns the call for when the line ends (or stops); calling it twice is harmless. */
export function duck(): () => void {
  voices++;
  clearTimeout(unduckTimer);
  if (wanted && getMusicOn()) level?.set(LEVEL.duck, FADE.duck);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    voices = Math.max(0, voices - 1);
    if (voices > 0) return;
    clearTimeout(unduckTimer);
    unduckTimer = setTimeout(() => { if (wanted && getMusicOn() && voices === 0) level?.set(LEVEL.play, FADE.unduck); }, UNDUCK_DELAY_MS);
  };
}

// A hidden tab (another app, a locked phone) pauses the music; back, it fades in again.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!wanted || !getMusicOn() || !el) return;
    if (document.hidden) stopMusic();
    else startMusic();
  });
}

/** For the dev-server screen scripts: what the music is doing now. */
export const musicNow = () => ({ src: el?.src ?? '', paused: el?.paused ?? true, time: el?.currentTime ?? 0, level: level?.now() ?? 0, voices });

/** For the tests: forget everything. */
export function resetMusicForTests(): void {
  el = undefined; level = undefined; wanted = false; unlocked = false; voices = 0; clearTimeout(unduckTimer);
}
