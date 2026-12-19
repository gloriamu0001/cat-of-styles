// The New find page's short line (stage 5c, F5; room/found.ts). Pure, so tests can check it without Phaser.

/** The longest short line, in characters, before it is cut to the clause with the key word. */
const SHORT = 90;

/** A run of the short line: its words, and whether they are a key word (red). */
export interface Run { s: string; key: boolean }

/**
 * The find's short line from its card text (stage 5c, F5): the first sentence with a **key word**; when that sentence is
 * longer than SHORT characters, only its clause with the first key word. A text with no key word gives its first
 * sentence, cut at a word to SHORT characters. Single *italic* marks go.
 */
export function shortLine(text: string): Run[] {
  const para = text.split('\n')[0].replace(/(^|[^*])\*(?!\*)([^*]+)\*(?!\*)/g, '$1$2');
  const sentences = (para.match(/(?:\*\*[^*]+\*\*|[^.!?。！？*]|\*)+[.!?。！？]*['’"”]?/g) ?? []).map((x) => x.trim()).filter(Boolean);
  const plain = (s: string) => s.replace(/\*\*/g, '');
  let line = sentences.find((x) => x.includes('**'));
  if (!line) {
    const s = plain(sentences[0] ?? '');
    const cut = s.lastIndexOf(' ', SHORT - 1);
    line = s.length <= SHORT ? s : `${s.slice(0, cut > 0 ? cut : SHORT - 1)}…`;
  } else if (plain(line).length > SHORT) {
    const clauses = line.match(/(?:\*\*[^*]+\*\*|[^,;:，；：*]|\*)+[,;:，；：]?/g) ?? [line];
    line = clauses.find((x) => x.includes('**'))!.trim().replace(/[,;:，；：]$/, '');
    line = line.charAt(0).toUpperCase() + line.slice(1);
  }
  return line.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((s) => (s.startsWith('**') ? { s: s.slice(2, -2), key: true } : { s, key: false }));
}
