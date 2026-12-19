import { describe, expect, it } from 'vitest';
import { apply, newGame } from '../src/shared/engine.ts';
import { grade, revealCues, revealScript, revealSteps, revealStops, verdictLines } from '../src/shared/reveal.ts';
import { corePath } from '../src/shared/solver.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub, sec } = loadContent();
const script = revealScript(pub, sec.endings, sec.solution);

describe('the reveal strip (step 5.9)', () => {
  it('each cue gets its block, in telling order, with the notebook items it rests on', () => {
    let s = newGame(pub, 0);
    for (const a of corePath(pub)) s = apply(pub, s, a, 0).state;
    s = { ...s, accusation: { who: ['alfred', 'evie'], how: 'c', why: 'b', ending: 'reveal' } };
    const cues = revealCues(script, s);
    const steps = revealSteps(script, cues);
    expect(steps).toHaveLength(cues.length);
    const order = steps.map((x) => x.step);
    expect(order).toEqual([...order].sort((a, b) => a - b)); // the strip only moves forward
    expect(new Set(order)).toEqual(new Set([0, 1, 2, 3]));
    const at = (id: string) => steps[cues.findIndex((c) => c.id === id)];
    expect(at('end-R20').step).toBe(script.blocks.findIndex((b) => b.name === 'reveal.money'));
    expect(at('end-R20').needs).toEqual(['E24']);
    expect(Object.values(revealStops(script, cues))).toEqual(['A love story', 'The money, and the letter', 'The plan', 'The innocents']); // part 1 after the opening line, then before each later part
    expect(revealStops(script, cues)[1]).toBe('A love story');
  });

  it('a fallback line goes with the step of the line after it', () => {
    const s = newGame(pub, 0); // nothing found: a fallback before each block's first missed item
    const cues = revealCues(script, s);
    const steps = revealSteps(script, cues);
    cues.forEach((c, i) => { if (c.id?.startsWith('end-fallback')) expect(steps[i].step).toBe(steps[i + 1].step); });
    expect(cues.some((c) => c.id?.startsWith('end-fallback'))).toBe(true);
  });
});

describe('the Verdict line for naming one too many', () => {
  const v = script.verdict!;
  const line = (who: string[]) => verdictLines(v, { who, how: v.key.how, why: v.key.why }).who;
  it('both culprits and an innocent: still Half right, with its own line', () => {
    const a = { who: [...v.key.who, 'john'], how: v.key.how, why: v.key.why };
    expect(grade(v.key, a).who).toBe('half');
    expect(line(a.who).half).toBe(v.lines.who.extra);
  });
  it('one culprit, or one with an innocent, keeps the plain Half right line', () => {
    expect(line([v.key.who[0]!]).half).toBe(v.lines.who.half);
    expect(line([v.key.who[0]!, 'john']).half).toBe(v.lines.who.half);
  });
});
