// Design success checks 1 (the core path is solvable from fixed content) and 9 (the missing-clue test).
import { describe, expect, it } from 'vitest';
import type { PublicContent } from '../src/shared/content.ts';
import { apply, newGame } from '../src/shared/engine.ts';
import { closure, corePath } from '../src/shared/solver.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub, sec } = loadContent();
const core = { coreOnly: true };

// The content with one id gone everywhere it can enter the notebook.
function without(id: string): PublicContent {
  return {
    ...pub,
    evidence: pub.evidence.filter((e) => e.id !== id),
    lines: pub.lines.filter((l) => l.id !== id),
    scenes: pub.scenes.filter((s) => s.id !== id),
    beats: pub.beats.map((b) => ({ ...b, lines: b.lines.filter((x) => x !== id), adds: b.adds?.filter((x) => x !== id) })),
  };
}

// Closure alone: acts open only on their clues (R6), so time never unsticks play and there is no tick to send.
const solveWithBackstops = (content: PublicContent) => closure(content, newGame(content, 0), core);

// Routes count a notebook id once it is held, and a state route (`seen:E07:2`, `E35:planted`; S17) once its flag is
// set, so E07, E35 and E36 seen only in their early, empty states no longer count.
const held = (s: { notebook: string[]; flags: string[] }, id: string) => s.notebook.includes(id) || s.flags.includes(id);
/** The item a route id stands for: `seen:E07:2` and `E35:planted` are E07 and E35. */
const itemOf = (id: string) => (id.startsWith('seen:') ? id.split(':')[1] : id.split(':')[0]);
// The largest number of complete routes that share no item.
function independent(routes: string[][]): number {
  let best = 0;
  for (let mask = 1; mask < 1 << routes.length; mask++) {
    const chosen = routes.filter((_, i) => mask & (1 << i));
    const ids = chosen.flat().map(itemOf);
    if (new Set(ids).size === ids.length) best = Math.max(best, chosen.length);
  }
  return best;
}

describe('fair play', () => {
  it('the core chain is reachable from fixed content alone', () => {
    const { notebook } = closure(pub, newGame(pub, 0), core);
    expect(sec.solution.coreChain.filter((id) => !notebook.includes(id))).toEqual([]);
  });

  it('corePath replays from a new game to the same notebook', () => {
    let s = newGame(pub, 0);
    for (const a of corePath(pub)) s = apply(pub, s, a, 0).state;
    expect(s.notebook).toEqual(closure(pub, newGame(pub, 0), core).notebook);
  });

  it('removing any one core item leaves two routes to every conclusion', () => {
    const failures: string[] = [];
    for (const id of sec.solution.coreChain.filter((x) => !sec.routes.gates.includes(x))) {
      const content = without(id);
      const end = solveWithBackstops(content);
      for (const c of sec.routes.conclusions) {
        const complete = c.routes.filter((r) => r.every((x) => held(end, x)));
        const n = independent(complete);
        if (n < c.minIndependent) failures.push(`without ${id}: "${c.conclusion}" has ${n} independent routes`);
      }
    }
    expect(failures).toEqual([]);
  });
});
