import { has, url } from './assets.ts';

// Voices fetched ahead (speed plan, fix 3) are kept in memory and played from there: a media element's own request is not
// served from the HTTP cache when the server says no-cache (vite preview) or asks for a byte range, so warming the cache
// alone does not take the wait away. Only the newest KEEP files stay; an older one is fetched again if it comes back.

const KEEP = 48;
const kept = new Map<string, string>(); // file -> object URL, oldest first
const asked = new Set<string>();

/** Fetches each voice file into memory, once while it is kept; a failed fetch may be tried again later. Nothing waits for it. */
export function keepVoices(files: readonly (string | undefined)[]): void {
  for (const f of files) {
    if (!f || asked.has(f) || !has(f)) continue;
    asked.add(f);
    void fetch(url(f))
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => {
        kept.set(f, URL.createObjectURL(b));
        while (kept.size > KEEP) {
          const [old, u] = kept.entries().next().value as [string, string];
          kept.delete(old); asked.delete(old); URL.revokeObjectURL(u);
        }
      })
      .catch(() => { asked.delete(f); });
  }
}

/** Where a voice plays from: its kept copy when there is one, else its address. */
export const voiceUrl = (file: string): string => kept.get(file) ?? url(file);
