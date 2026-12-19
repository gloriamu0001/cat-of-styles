// What Poirot's hint points at (step 5.4; spec "Cues"): after a hint's firm level, the thing it names glows steadily
// until the cat has found it. Hints carry no target of their own; the item a hint waits for (`not found` in its
// condition) is the thing it points at. Pure, for tests.
import type { Condition, GameState, PublicContent } from '../../shared/content.ts';
import { evaluate } from '../../shared/engine.ts';

/** The ids a condition waits to be found: each `found` under a `not`. */
function waitsFor(c: Condition, under = false): string[] {
  if ('found' in c) return under ? [c.found] : [];
  if ('not' in c) return waitsFor(c.not, !under);
  if ('all' in c) return c.all.flatMap((x) => waitsFor(x, under));
  if ('any' in c) return c.any.flatMap((x) => waitsFor(x, under));
  return [];
}

/** The items the hints heard at their firm level point at now: hints still open, items not found yet. */
export function hintedItems(pub: PublicContent, s: GameState): string[] {
  return pub.hints
    .filter((h) => s.hintsUsed.includes(`${h.id}:firm`) && evaluate(h.when, s))
    .flatMap((h) => waitsFor(h.when))
    .filter((id) => !s.notebook.includes(id));
}
