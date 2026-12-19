// Phone and browser differences. Owner: lane F.
import { fontFor, getLanguage, t } from './i18n.ts';

/** A touch screen without a hovering pointer (phones, tablets). */
export const isTouch = (): boolean => matchMedia('(hover: none)').matches;

/** The way-on prompt under a line or card that waits for the player, in the platform's words. */
export const goOnWords = (): string => (isTouch() ? t('Tap to go on') : t('Enter or click to go on'));

/** A cue's caption in the player's language; on touch, a how-to line says "Tap" (its voice stays the English cue's). */
export function caption(text: string): string {
  const tap: Record<string, string> = isTouch() ? {
    'Click a person, then a topic. Poirot asks; I supply the charm.': t('Tap a person, then a topic. Poirot asks; I supply the charm.'),
    "Click the drawer. I don't take orders; I simply agree.": t("Tap the drawer. I don't take orders; I simply agree."),
  } : {};
  return tap[text] ?? t(text);
}

/**
 * How-to words on a touch screen (review fix S8): "Tap" for "Click" (Dutch "Tik" for "Klik"); other text as it is.
 * Applied to the steps, the map's help and the pointers, after translation.
 */
export function touchWords(text: string, touch = isTouch()): string {
  if (!touch) return text;
  return text.replace(/\bClick\b/g, 'Tap').replace(/\bclick\b/g, 'tap').replace(/\bclicks\b/g, 'taps')
    .replace(/\bKlik\b/g, 'Tik').replace(/\bklik\b/g, 'tik').replace(/点击/g, '轻点');
}

export const POOL_SIZE = 8;
// 10 ms of silence.
const SILENT = 'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

let pool: HTMLAudioElement[] | undefined;
let next = 0;

/**
 * Unlocks sound on the first tap (iPhone): iOS lets an audio element play only after a tap has played that same element,
 * so this plays a pool of silent elements, which pooledAudio then reuses. Call it first in the tap's handler, before any await.
 */
export const unlockAudio = async (): Promise<void> => {
  if (pool) return;
  const els = Array.from({ length: POOL_SIZE }, () => new Audio(SILENT));
  pool = els;
  // All play() calls happen here, synchronously, inside the tap.
  const plays = els.map((a) => a.play().catch(() => {}));
  await Promise.all(plays);
  // A voice may already have taken an element while the plays settled: pause only the ones still holding the silence.
  els.forEach((a) => { if (a.src === SILENT) a.pause(); });
};

/** Every `Audio` is made here. After the unlock: the next pooled element, paused, with this src. Before it: a new element. */
// shortcut: round-robin pool of 8; a paused voice is reused after 8 newer sounds; upgrade to explicit release if sounds ever overlap more
export const pooledAudio = (src: string): HTMLAudioElement => {
  const a = pool ? pool[next++ % POOL_SIZE] : new Audio(src);
  if (pool) { a.pause(); a.loop = false; a.volume = 1; a.src = src; } // as new: the intro's music element loops and fades
  return a;
};

const standalone = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches
  || (navigator as { standalone?: boolean }).standalone === true;

/** A tip for iPhone players in a browser tab (add to home screen); undefined elsewhere. */
export const iphoneTip = (ua: string = navigator.userAgent, home: boolean = standalone()): string | undefined =>
  /iPhone|iPod/.test(ua) && !home ? t('For full screen: Share, then Add to Home Screen.') : undefined;

/** Fills the portrait "turn your phone" text in the current language, again whenever the orientation changes. */
export function mountTurnScreen(): void {
  const p = document.querySelector<HTMLElement>('#turn p');
  if (!p) return;
  const fill = () => { p.textContent = t('Turn your screen sideways'); p.style.fontFamily = fontFor(getLanguage()); };
  fill();
  matchMedia('(orientation: portrait)').addEventListener('change', fill);
}
