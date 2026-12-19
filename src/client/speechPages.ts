// Pages of a spoken line (spec: Speech): a bubble shows at most 3 lines, a subtitle 2. A long line is cut at sentence
// ends; a sentence still too long at its commas, then between words (or Chinese characters). Text never shrinks.
// Pure, so tests can measure with a model of the font; the game measures with the real text object.

export const MAX_LINES = { bubble: 3, subtitle: 2 } as const;

const CJK = '\\u3400-\\u9fff\\uf900-\\uff60';
const CLOSE = '"\'”’」』）)';
/** Sentences, then clauses, then words or single Chinese characters; each part keeps its trailing space. */
const LEVELS = [
  new RegExp(`[^.!?…。！？]*[.!?…。！？]+[${CLOSE}]*\\s*|[^.!?…。！？]+`, 'g'),
  new RegExp(`[^,;:，；、：]*[,;:，；、：]+[${CLOSE}]*\\s*|[^,;:，；、：]+`, 'g'),
  new RegExp(`[${CJK}][${CLOSE}。，、；：！？]*\\s*|[^\\s${CJK}]+\\s*|\\s+`, 'g'),
];
// "Mr. Inglethorp" is one sentence: a title's full stop does not end it.
const TITLE = /\b(Mr|Mrs|Ms|Dr|St|Mme|Mevr|M)\.\s*$/i;

function parts(text: string, level: number): string[] {
  const out: string[] = [];
  for (const p of text.match(LEVELS[level]) ?? [text]) {
    if (level === 0 && out.length && TITLE.test(out[out.length - 1])) out[out.length - 1] += p;
    else out.push(p);
  }
  return out;
}

/**
 * `text` cut into pages of at most `maxLines` lines each, as `lines(piece)` counts them once wrapped. Whole sentences
 * share a page while they fit. Only a single word wider than the box can make a page longer.
 */
export function pages(text: string, maxLines: number, lines: (piece: string) => number, level = 0): string[] {
  // An authored page break (a line of ---, as cards use) always starts a new page and is never shown.
  if (level === 0 && /\n\s*---\s*(\n|$)/.test(text)) return text.split(/\s*\n\s*---\s*(?:\n\s*|$)/).flatMap((t) => pages(t, maxLines, lines));
  text = text.replace(/\s+/g, ' ').trim();
  if (!text) return [];
  if (lines(text) <= maxLines || level >= LEVELS.length) return [text];
  const out: string[] = [];
  let run = '';
  for (const part of parts(text, level)) {
    if (lines((run + part).trim()) <= maxLines) { run += part; continue; }
    if (lines(part.trim()) <= maxLines) {
      if (run.trim()) out.push(run.trim());
      run = part;
    } else {
      const sub = pages(part, maxLines, lines, level + 1);
      // the start of a cut sentence may share a page with the sentences before it
      if (run.trim() && sub.length && lines(run + sub[0]) <= maxLines) sub[0] = run + sub[0];
      else if (run.trim()) out.push(run.trim());
      run = (sub.pop() ?? '') + (/\s$/.test(part) ? ' ' : ''); // the rest of a cut sentence may share a page with the next one
      out.push(...sub);
    }
  }
  if (run.trim()) out.push(run.trim());
  return out;
}
