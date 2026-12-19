import type * as Phaser from 'phaser';
import type { Cue, PublicContent } from '../shared/content.ts';
import { latestState } from './api.ts';
import { cardContent, voicePath } from './cueRun.ts';
import { need } from './loader.ts';
import { keepVoices } from './voiceCache.ts';

// Fetching ahead (speed plan, fixes 3 and 4): a card's close-up and the voices of what plays are asked for while the cat
// walks there, so the card and its first line show without a wait. Nothing waits for these.

/** The voices of a cue list, in order. */
export const warmCues = (cues: readonly Cue[]): void => keepVoices(cues.map((c) => voicePath(c)));

/**
 * What a find of `item` will show, as soon as the cat heads for it: its close-up as a texture (so the card opens with it),
 * the cat's first line's voice, and Poirot's lines before and after it.
 */
export function warmFind(scene: Phaser.Scene, pub: PublicContent, item: string): void {
  const s = latestState();
  if (!s || !pub.evidence.some((e) => e.id === item)) return;
  const c = cardContent(pub, s, item);
  void need(scene, [c.image]);
  warmCues([...(pub.cues[`before:${item}`] ?? []), ...c.cues, ...(pub.cues[`after:${item}`] ?? [])]);
}
