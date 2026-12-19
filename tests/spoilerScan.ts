import type { SecretContent } from '../src/shared/content.ts';

// Every string inside a value, however deeply nested.
export const strings = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];
export const words = (t: string) => t.toLowerCase().split(/\s+/).filter(Boolean);
/** Text as one lowercase, single-spaced string, padded so whole-word windows match. */
export const normalise = (parts: string[]) => ` ${parts.map((s) => words(s).join(' ')).join(' \n ')} `;

/** 8-word windows from secret text (hidden meanings, solution, endings) found in `text`. */
export function windowLeaks(text: string, sec: SecretContent): string[] {
  const secret = strings([sec.hidden, sec.solution, sec.endings]).map(words).filter((w) => w.length >= 8);
  return secret.flatMap((w) => w.slice(0, w.length - 7).map((_, i) => w.slice(i, i + 8).join(' ')))
    .filter((window) => text.includes(` ${window} `));
}

/** Phrases from spoilers.json found in `text`. */
export const phraseLeaks = (text: string, sec: SecretContent): string[] =>
  sec.spoilers.filter((p) => text.toLowerCase().includes(p.toLowerCase()));
