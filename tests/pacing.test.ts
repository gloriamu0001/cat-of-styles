import { describe, expect, it } from 'vitest';
import type { GameState, PublicContent } from '../src/shared/content.ts';
import { actions, apply, callAnswered, creakDue, newGame, route, showReaction, waiting } from '../src/shared/engine.ts';
import { nextHint } from '../src/shared/text.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();
const MIN = 60_000;

describe('hints', () => {
  it('hint goes soft, firm, then reason; then the next stuck point', () => {
    // A new night: nobody has the keys yet, so the first stuck point is the bedroom; then it repeats (review fixes S3:
    // the bottle hint waits for the keys, so presses 4 to 6 never point into the locked bedroom).
    let s = newGame(pub, 0);
    expect(nextHint(pub, s, 0)).toEqual({ id: 'bedroom', level: 'soft' });
    s = apply(pub, s, { type: 'hint' }, 0).state;
    expect(nextHint(pub, s, 0)).toEqual({ id: 'bedroom', level: 'firm' });
    s = apply(pub, s, { type: 'hint' }, 0).state;
    expect(nextHint(pub, s, 0)).toEqual({ id: 'bedroom', level: 'reason' });
    s = apply(pub, s, { type: 'hint' }, 0).state;
    expect(nextHint(pub, s, 0)).toEqual({ id: 'bedroom', level: 'reason' });
    expect(nextHint(pub, { ...s, notebook: ['JC1'] }, 0)).toEqual({ id: 'bottle', level: 'soft' });
    expect(s.hintsUsed).toEqual(['bedroom:soft', 'bedroom:firm', 'bedroom:reason']);
  });

  it('no hint when nothing is stuck', () => {
    // Only the bedroom hint, and the keys are found: no hint's condition holds (real play always has one; see hints.test.ts).
    const only = { ...pub, hints: pub.hints.filter((h) => h.id === 'bedroom') };
    const s: GameState = { ...newGame(only, 0), notebook: ['JC1'] };
    expect(nextHint(only, s, 0)).toBeNull();
    expect(apply(only, s, { type: 'hint' }, 0).state.hintsUsed).toEqual([]);
  });
});

describe('the call upstairs', () => {
  it('"Go up" walks the cat to the event area through open doors, one travel at a time', () => {
    const at = (area: string): GameState => ({ ...newGame(pub, 0), act: 4, area, notebook: ['JC1'] }); // act 4 always has the keys
    expect(route(pub, at('A10'), 'A02')).toEqual(['A09', 'A01', 'A02']);
    expect(route(pub, at('A06'), 'A02')).toEqual(['A01', 'A02']);
    expect(route(pub, at('A02'), 'A02')).toEqual([]);
    // Each step is an action the server accepts.
    let s = at('A10');
    for (const area of route(pub, s, 'A02')) {
      expect(actions(pub, s)).toContainEqual({ type: 'travel', area });
      s = apply(pub, s, { type: 'travel', area }, 0).state;
    }
    expect(s.area).toBe('A02');
  });
});

describe('nothing is lost', () => {
  // Act 4 has opened and EV2 has fired; the cat is in the hall and has not gone up yet.
  const called: GameState = { ...newGame(pub, 0), act: 4, area: 'A01', notebook: ['JC1'], flags: ['EV1', 'beat:EV1', 'EV2', 'beat:EV2'] };

  it('walking up by hand answers the call, so the boots sequence plays; the meow after it brings Poirot to the vases', () => {
    const after = apply(pub, called, { type: 'travel', area: 'A02' }, 0).state;
    expect(callAnswered(pub, called, after)).toBe(pub.events.EV2);
    expect(after.notebook).not.toContain('PO4'); // Poirot is not there yet
    const meow = apply(pub, after, { type: 'call' }, 0);
    expect(meow.state.poirot).toBe('A02');
    expect(meow.added).toContain('PO4'); // EV2 ends with the meow (decision 15)
    // Anywhere else, or with no call waiting, nothing plays.
    expect(callAnswered(pub, called, apply(pub, called, { type: 'travel', area: 'A03' }, 0).state)).toBeUndefined();
    const quiet: GameState = { ...newGame(pub, 0), act: 3, area: 'A01' };
    expect(callAnswered(pub, quiet, apply(pub, quiet, { type: 'travel', area: 'A02' }, 0).state)).toBeUndefined();
  });

  it('the waiting call creaks every 20 seconds, from its own timestamp; there is no tick (R6)', () => {
    expect(creakDue(pub, newGame(pub, 0), 99 * MIN, 0)).toBe(false); // no call waiting
    expect(creakDue(pub, called, 20_000, 0)).toBe(true);
    expect(creakDue(pub, called, 20_000, 5_000)).toBe(false);
    // Once the accusation is locked the clock stays silent.
    const over: GameState = { ...called, accusation: { who: ['alfred'], how: 'E', why: 'A', ending: 'arrest' } };
    expect(creakDue(pub, over, 99 * MIN, 0)).toBe(false);
  });

  it('a queued call is dropped once the newest state shows it answered', () => {
    // A queued "Go up": once the cat has been up (PO4), no call is waiting any more.
    expect(waiting(pub, called)).toBe(pub.events.EV2);
    const up = apply(pub, called, { type: 'travel', area: 'A02' }, 0).state;
    expect(waiting(pub, up)).toBe(pub.events.EV2); // until Poirot comes and finds the vases moved
    expect(waiting(pub, apply(pub, up, { type: 'call' }, 0).state)).toBeUndefined();
  });
});

describe('reactions', () => {
  it('an act opened by a show is not the shown person\'s reaction', () => {
    // Test content: showing the bottle to Bauerstein opens act 2, which fires an unrelated beat with Poirot's line PO1.
    const test: PublicContent = structuredClone(pub);
    test.acts[1].opensWhen = { shown: { item: 'E14', to: 'bauerstein' } };
    test.beats.push({ id: 'unrelated', needs: { act: 2 }, lines: ['PO1'] });
    const before: GameState = { ...newGame(test, 0), area: 'A06', notebook: ['E14'] };
    const out = apply(test, before, { type: 'show', item: 'E14', to: 'bauerstein' }, 0);
    expect(out.events).toContain('act:2');
    expect(out.added).toContain('PO1');
    expect(showReaction(test, before, out, 'bauerstein')).toEqual(['DB7']);
  });
});
