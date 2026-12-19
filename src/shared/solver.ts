import type { Action, GameState, PublicContent } from './content.ts';
import { actions, apply, newGame } from './engine.ts';

// Everything apply can add to; each only grows, so an unchanged size means no progress.
const progress = (s: GameState) => [s.notebook.length, s.flags.length, s.shown.length, s.act].join();

/**
 * Applies every available action until nothing changes: in each pass the cat walks to every reachable area and back,
 * using everything there alone first (private scenes need Poirot away, R4), then meows for Poirot and uses what he
 * opens (reading, talk, shows, R1). Hints are skipped. Every action that made progress, every meow and every travel is
 * appended to `path`. Each pass ends with Poirot away from the rooms visited before the last one, so a scene that waits
 * where he stood is heard in the next pass.
 */
export function closure(pub: PublicContent, start: GameState, opts: { coreOnly?: boolean } = {}, path: Action[] = []): GameState {
  let s = start;
  const step = (a: Action) => { path.push(a); s = apply(pub, s, a, 0).state; };
  // After each step the list is asked again: a step can move Poirot (an act sends him to the hall) and close actions.
  const useAll = () => {
    for (let again = true; again;) {
      again = false;
      for (const a of actions(pub, s, opts)) {
        if (a.type === 'travel' || a.type === 'hint' || a.type === 'call') continue;
        const before = progress(s);
        const next = apply(pub, s, a, 0).state;
        if (progress(next) !== before) { path.push(a); s = next; again = true; break; }
      }
    }
  };
  const visit = (seen: Set<string>) => {
    seen.add(s.area);
    useAll();
    if (actions(pub, s, { coreOnly: true }).some((a) => a.type === 'call')) { step({ type: 'call' }); useAll(); }
    for (const a of actions(pub, s, opts)) {
      if (a.type !== 'travel' || seen.has(a.area)) continue;
      const back = s.area;
      step(a);
      visit(seen);
      step({ type: 'travel', area: back });
    }
  };
  for (let before = ''; before !== progress(s);) {
    before = progress(s);
    visit(new Set());
  }
  return s;
}

/** The core actions, in order, that take a new game to the end of `closure`. Used by the dev jump. */
export function corePath(pub: PublicContent): Action[] {
  const path: Action[] = [];
  closure(pub, newGame(pub, 0), { coreOnly: true }, path);
  return path;
}
