import type { Cue, GameState, PublicContent } from './content.ts';

/** A cue of the reveal script (content/secret/endings.json); `if` keeps only `found:<id>`, `seen:<id>:<n>`, `!` and `a|b` terms. */
export type RevealCue = Cue & { needs?: string[]; in?: string[]; if?: string[] };
export interface RevealScript { fallback: Cue[]; blocks: { name: string; title?: string; cues: RevealCue[] }[]; files: string[]; verdict?: Verdict }

/** Step 4.1, Solve: the three parts of the player's case, and how each is marked on the Verdict. */
export type Part = 'who' | 'how' | 'why';
export type Grade = 'right' | 'half' | 'wrong';
export const PARTS: Part[] = ['who', 'how', 'why'];
/** The answer key (content/secret/solution.json): `half` lists the options that are Half right. */
export interface CaseKey { who: string[]; how: string; why: string; half: { how: string[]; why: string[] } }
/** Poirot's line for each part and grade (`extra`: Who with both names and an innocent too), and the reveal line for each part the player got right. */
export interface Verdict { key: CaseKey; lines: Record<Part, Record<Grade, string> & { extra?: string }>; right: Record<Part, Cue> }

/** Who (one name or more): Right with exactly the key's names, Half right with any of them (beside an innocent too), else Not quite; How and Why by option. */
export function grade(key: CaseKey, a: GameState['accusation']): Record<Part, Grade> {
  const who = a.who ?? [];
  const hits = who.filter((p) => key.who.includes(p)).length;
  const one = (p: 'how' | 'why'): Grade => (a[p] === key[p] ? 'right' : key.half[p].includes(a[p] ?? '') ? 'half' : 'wrong');
  return { who: !hits ? 'wrong' : hits === key.who.length && hits === who.length ? 'right' : 'half', how: one('how'), why: one('why') };
}

/** The Verdict's lines for this case: naming every culprit and an innocent too is still Half right, with its own line. */
export function verdictLines(v: Verdict, a: GameState['accusation']): Verdict['lines'] {
  return tooMany(v, a) ? { ...v.lines, who: { ...v.lines.who, half: v.lines.who.extra! } } : v.lines;
}
/** Every culprit named, and an innocent too: Who is Half right, with the `extra` line. */
const tooMany = (v: Verdict, a: GameState['accusation']): boolean => {
  const who = a.who ?? [];
  return !!v.lines.who.extra && who.length > v.key.who.length && v.key.who.every((p) => who.includes(p));
};
/** The voice id of one Verdict line (`verdict-who-right`, `verdict-who-extra`…); tools/voices.ts records it under content/secret/media. */
export const verdictId = (part: string, line: string) => `verdict-${part}-${line}`;
/** The voice id of each part's Verdict line, for this case and its grades. */
export const verdictVoices = (v: Verdict, a: GameState['accusation'], grades: Record<Part, Grade>): Record<Part, string> =>
  Object.fromEntries(PARTS.map((p) => [p, verdictId(p, p === 'who' && grades.who === 'half' && tooMany(v, a) ? 'extra' : grades[p])])) as Record<Part, string>;

/** The reveal as a storybook (2026-12-18): four parts told in story order; each cue's `pic` is its storybook page. */
export const REVEAL_BLOCKS = ['reveal.love', 'reveal.money', 'reveal.plan', 'reveal.innocents'];
export const REVEAL_DROP = ['end-R23'];

/** The public words a quote cue repeats: a scene beat (`S2-3`), a line, or a document, from `from` on. */
function quoted(pub: PublicContent, [src, from]: [string, string]): string {
  const [scene, beat] = src.split('-');
  const full = pub.scenes.find((x) => x.id === scene)?.beats[Number(beat) - 1]?.text
    ?? pub.lines.find((l) => l.id === src)?.text ?? pub.evidence.find((e) => e.id === src)?.docText ?? '';
  if (!full.includes(from)) throw new Error(`endings.json: "${from}" is not in ${src}`);
  return full.slice(full.indexOf(from));
}

const fix = (p?: string) => p?.replace('api/secret-media/', 'reveal/');

/**
 * The arrest reveal for the minimal game: nobody is named, so `named:` terms are false. `files` is filled by tools/reveal.ts.
 * Given the answer key, the script carries the Verdict too.
 */
export function revealScript(pub: PublicContent, endings: unknown, solution?: CaseKey): RevealScript {
  const e = endings as { titles?: Record<string, string>; fallback: Cue[]; blocks: Record<string, (RevealCue & { est?: number; quote?: [string, string] })[]>; verdict: Verdict['lines']; right: Verdict['right'] };
  const blocks = REVEAL_BLOCKS.map((name) => ({
    name, ...(e.titles?.[name] ? { title: e.titles[name] } : {}),
    cues: e.blocks[name].flatMap(({ est: _e, quote, ...c }): RevealCue[] => {
      if (c.in && !c.in.includes('arrest')) return [];
      if (c.id && REVEAL_DROP.includes(c.id)) return [];
      const bad = c.if?.find((x) => x.split('|').some((y) => !/^!?(found|seen|named):[^\s|]+$/.test(y) || (x.includes('|') && y.includes('named:'))));
      if (bad) throw new Error(`endings.json: unknown condition "${bad}"`); // a typo must not pass as "not found"
      if (c.if?.some((x) => x.startsWith('named:'))) return [];
      const cond = c.if?.filter((x) => !x.startsWith('!named:'));
      const { if: _i, in: _n, ...rest } = c;
      return [{
        ...rest, ...(cond?.length ? { if: cond } : {}),
        ...(quote ? { text: quoted(pub, quote) } : {}),
        ...(c.image ? { image: fix(c.image) } : {}), ...(c.clip ? { clip: fix(c.clip) } : {}),
      }];
    }),
  }));
  // Only the key: solution.json's other fields (coreChain, actAnswers) stay out of reveal.json.
  const verdict = solution && { key: { who: solution.who, how: solution.how, why: solution.why, half: solution.half }, lines: e.verdict, right: e.right };
  return { fallback: e.fallback, blocks, files: [], ...(verdict ? { verdict } : {}) };
}

const held = (s: GameState, id: string) => s.notebook.includes(id) || s.flags.includes(id);
/** One `if` term: `found:<id>` (a notebook id or flag), `seen:<id>:<n>` (the cat looked at that state), `!` negates, `a|b` holds if either does. */
export const holdsTerm = (s: GameState, term: string): boolean => term.split('|').some((t) => {
  const body = t.replace(/^!/, '');
  return held(s, body.startsWith('found:') ? body.slice('found:'.length) : body) !== t.startsWith('!');
});

/**
 * The cues to play for this notebook: gated cues filtered, and a fallback line before the first missed item of each block.
 * The storybook tells one story, so the Verdict's "you were right" lines no longer break into it.
 */
export function revealCues(script: RevealScript, s: GameState): Cue[] {
  let fb = 0;
  const out = script.blocks.flatMap((b) => {
    const cues = b.cues.filter((c) => (c.if ?? []).every((t) => holdsTerm(s, t)));
    const miss = cues.findIndex((c) => c.needs && !c.needs.some((n) => held(s, n)));
    return cues.flatMap((c, i): Cue[] => {
      const { needs: _n, in: _i, if: _f, ...cue } = c;
      return i === miss ? [script.fallback[Math.min(fb++, 1)], cue] : [cue];
    });
  });
  return out.map((c, i) => (i === out.length - 1 ? { ...c, wait: true } : c));
}

/**
 * Step 5.9: for each cue of `revealCues(script, s)`, the block it tells (an index into `script.blocks`) and the notebook
 * items it rests on (its `needs`). A fallback line goes with the cue after it.
 */
export function revealSteps(script: RevealScript, cues: Cue[]): { step: number; needs: string[] }[] {
  const of = new Map<string, { step: number; needs: string[] }>();
  script.blocks.forEach((b, step) => b.cues.forEach((c) => of.set(c.id ?? c.text, { step, needs: c.needs ?? [] })));
  const out = cues.map((c) => of.get(c.id ?? c.text));
  const fallback = new Set(script.fallback.map((c) => c.id));
  for (let i = out.length - 1, next = script.blocks.length - 1; i >= 0; i--) {
    if (out[i]) next = out[i]!.step;
    else if (fallback.has(cues[i].id)) out[i] = { step: next, needs: [] };
  }
  let prev = 0;
  return out.map((o) => (o ? ((prev = o.step), o) : { step: prev, needs: [] }));
}

/**
 * The film's stops (src/client/film/reveal.ts), each part's title shown over its first page: before the first played cue
 * of each later part, and for the first part after Poirot's opening line in the room (Gloria, 18 Dec: S2 has the part 1 title).
 */
export function revealStops(script: RevealScript, cues: Cue[]): Record<number, string> {
  const steps = revealSteps(script, cues), out: Record<number, string> = {};
  const first = script.blocks[steps[0]?.step ?? 0]?.title;
  if (first && cues.length > 1 && steps[1].step === steps[0].step) out[1] = first;
  steps.forEach((s, i) => { if (i > 0 && s.step !== steps[i - 1].step && script.blocks[s.step].title) out[i] = script.blocks[s.step].title!; });
  return out;
}
