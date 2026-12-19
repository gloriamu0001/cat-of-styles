import type { PublicContent } from './content.ts';

// Hints live in the engine, which records them in `apply`; exported here too, where the client looks for text helpers.
export { nextHint } from './engine.ts';

/** An authored page break in card text. */
export const PAGE_BREAK = '\n\n---\n\n';

const words = (t: string) => t.split(/\s+/).filter(Boolean);
const SENTENCE_END = /(?<=[.!?]["'”’)]*)\s+/;

/**
 * Splits card text into pages of at most `maxWords` words. Authored page breaks come first. A longer page
 * splits at line ends, then at sentence ends; only a single sentence over the limit is cut between words.
 */
export function paginate(text: string, maxWords = 70): string[] {
  const pages: string[] = [];
  for (const block of text.split(PAGE_BREAK)) {
    let page = '';
    let n = 0;
    for (const line of block.split('\n')) {
      const units = words(line).length <= maxWords ? [line] : line.split(SENTENCE_END).flatMap((s) => {
        const w = words(s);
        return w.length <= maxWords ? [s] : Array.from({ length: Math.ceil(w.length / maxWords) }, (_, i) => w.slice(i * maxWords, (i + 1) * maxWords).join(' '));
      });
      units.forEach((u, i) => {
        const w = words(u).length;
        if (n && n + w > maxWords) { pages.push(page.trim()); page = ''; n = 0; }
        page += page ? (i ? ' ' : '\n') + u : u; // sentences of one line stay on one line
        n += w;
      });
    }
    pages.push(page.trim());
  }
  return pages.filter(Boolean);
}

/** True when the picture exists. `manifest` holds paths relative to assets/, as built from import.meta.glob. */
export const hasAsset = (manifest: Set<string>, path: string): boolean => manifest.has(path);

/** A notebook entry's short name: the evidence name, "speaker: topic" for a line, or who was overheard for a scene. */
export function entryName(pub: PublicContent, id: string): string {
  const name = (who: string) => pub.characters.find((c) => c.id === who)?.name ?? who;
  const e = pub.evidence.find((x) => x.id === id);
  if (e) return e.name;
  const l = pub.lines.find((x) => x.id === id);
  if (l) return `${name(l.speaker)}: ${l.topic}`;
  const s = pub.scenes.find((x) => x.id === id);
  if (s) return s.label ?? `Overheard: ${overheard(pub, id)}`;
  return id;
}

/** Who speaks in an overheard scene, from data: "Mary and John". */
export function overheard(pub: PublicContent, id: string): string {
  const name = (who: string) => pub.characters.find((c) => c.id === who)?.name ?? who;
  const beats = pub.scenes.find((x) => x.id === id)?.beats ?? [];
  return [...new Set(beats.flatMap((b) => (b.speaker ? [name(b.speaker)] : [])))].join(' and ');
}

/** The house rules without their bold first line, as one line. */
