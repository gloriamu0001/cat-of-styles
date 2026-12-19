import { describe, expect, it } from 'vitest';
import type { Ability, Action, GameState } from '../src/shared/content.ts';
import { actions, apply, characterArea, current, describe as describeCond, evaluate, glow, hintPlan, newGame, poirotBusy, sceneWaiting, smellEntry } from '../src/shared/engine.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();
const MIN = 60_000;

// Applies actions in order and returns the final state plus everything added and announced on the way.
function play(s: GameState, list: Action[], now = 0) {
  const added: string[] = [];
  const events: string[] = [];
  for (const a of list) {
    const o = apply(pub, s, a, now);
    s = o.state; added.push(...o.added); events.push(...o.events);
  }
  return { state: s, added, events };
}
const travel = (...areas: string[]): Action[] => areas.map((area) => ({ type: 'travel', area }));
const use = (item: string, ability: Ability): Action => ({ type: 'use', item, ability });
const has = (s: GameState, a: Action) => actions(pub, s).some((x) => JSON.stringify(x) === JSON.stringify(a));
const CALL: Action = { type: 'call' };
const HINT: Action = { type: 'hint' }; // a neutral action: it opens nothing

// The cat in Emily's bedroom with the three act 2 clues found: John's keys first, with Poirot called down to him.
const ACT2_CLUES: Action[] = [...travel('A09', 'A01'), CALL, { type: 'topic', speaker: 'john', line: 'JC1' }, ...travel('A02'), CALL,
  use('E14', 'jump'), use('E11', 'sniff'), use('E05', 'sniff')];

describe('engine', () => {
  it('evaluate handles all, any and not', () => {
    const s = { ...newGame(pub, 0), notebook: ['E01'], flags: ['EV1'] };
    expect(evaluate({ all: [] }, s)).toBe(true);
    expect(evaluate({ all: [{ found: 'E01' }, { flag: 'EV1' }] }, s)).toBe(true);
    expect(evaluate({ all: [{ found: 'E01' }, { flag: 'EV2' }] }, s)).toBe(false);
    expect(evaluate({ any: [{ found: 'E99' }, { flag: 'EV1' }] }, s)).toBe(true);
    expect(evaluate({ any: [] }, s)).toBe(false);
    expect(evaluate({ not: { found: 'E01' } }, s)).toBe(false);
    expect(evaluate({ here: 'A09' }, s)).toBe(true); // the passage, where the night starts (intro remake)
  });

  it('apply is idempotent', () => {
    const s = play(newGame(pub, 0), [...travel('A09', 'A01'), CALL]).state;
    const first = apply(pub, s, use('E01', 'inspect'), 0);
    expect(first.added).toEqual(['E01']);
    const second = apply(pub, first.state, use('E01', 'inspect'), 0);
    expect(second.added).toEqual([]);
    expect(second.state.notebook).toEqual(first.state.notebook);
  });

  it('a gated item is not available before its condition', () => {
    const s = play({ ...newGame(pub, 0), notebook: ['JC1'] }, travel('A09', 'A01', 'A02')).state; // the bedroom's items wait for John's keys
    expect(s.area).toBe('A02');
    expect(actions(pub, s).some((a) => a.type === 'use' && a.item === 'E15')).toBe(false);
    expect(actions(pub, s).some((a) => a.type === 'use' && a.item === 'E14')).toBe(true);
  });

  it('showing evidence unlocks a reveal line', () => {
    // No Mary line has a reveal trigger in the content, so this uses Lawrence's LC6 (shown E31 or E37).
    const s: GameState = { ...newGame(pub, 0), act: 2, area: 'A06', poirot: 'A06', notebook: ['E31'] };
    const lc6: Action = { type: 'topic', speaker: 'lawrence', line: 'LC6' };
    expect(has(s, lc6)).toBe(false);
    const o = apply(pub, s, { type: 'show', item: 'E31', to: 'lawrence' }, 0);
    expect(o.added).toContain('LC6');
    expect(has(o.state, lc6)).toBe(true);
  });

  it('act 2 opens when its clues are found', () => {
    const { state, events } = play(newGame(pub, 0), ACT2_CLUES);
    expect(events).toContain('act:2');
    expect(state.act).toBe(2);
    expect(has(state, { type: 'travel', area: 'A01' })).toBe(true);
  });

  it('no act timers (R6): act 3 opens on E31, E23 and DO3, never on time', () => {
    const s = play(newGame(pub, 0), ACT2_CLUES, 5 * MIN).state;
    expect(s.actStartedAt[2]).toBe(5 * MIN);
    expect(apply(pub, s, HINT, 600 * MIN).state.act).toBe(2);
    const two = { ...s, notebook: [...s.notebook, 'E31', 'E23'] };
    expect(apply(pub, two, HINT, 0).state.act).toBe(2); // gate 5: Dorcas's quarrel account too
    const o = apply(pub, { ...two, notebook: [...two.notebook, 'DO3'] }, HINT, 0);
    expect(o.state.act).toBe(3);
    expect(o.events).toEqual(expect.arrayContaining(['act:3', 'EV1']));
    expect(o.state.flags).toContain('EV1');
  });

  it('EV2 sets the flag that changes E07 and makes E17 findable', () => {
    // Act 3 in Emily's bedroom, with act 4's clues already in the notebook.
    const s: GameState = { ...newGame(pub, 0), act: 3, area: 'A02', poirot: 'A02', notebook: ['JC1', 'E42', 'E29', 'E31'], flags: ['EV1'] }; // E17 waits for Poirot (R2)
    const e07 = pub.evidence.find((e) => e.id === 'E07')!;
    expect(has(s, use('E17', 'knock'))).toBe(false);
    const { state, events } = play(s, [HINT]);
    expect(events).toContain('act:4');
    expect(state.flags).toContain('EV2');
    expect(current(e07.states, state)!.text).toContain('has been forced');
    // The event sends Poirot out; the meow brings him back, PO4 plays, and only then is the letter offered (R2).
    expect(has(state, use('E17', 'knock'))).toBe(false);
    const back = play(state, [CALL]).state;
    expect(back.notebook).toContain('PO4');
    expect(has(back, use('E17', 'knock'))).toBe(true);
  });

  it("PO3 plays automatically on Poirot's first entry to A02 with the cat, once", () => {
    const s = play(newGame(pub, 0), [...travel('A09', 'A01'), CALL, { type: 'topic', speaker: 'john', line: 'JC1' }]).state;
    const alone = play(s, travel('A02'));
    expect(alone.added).toEqual([]); // the cat's first look: the seal waits for Poirot (gate 8)
    const first = play(alone.state, [CALL]);
    expect(first.added).toEqual(expect.arrayContaining(['PO2', 'PO3', 'E15']));
    expect(first.state.flags).toContain('PO3');
    const again = play(first.state, [...travel('A01'), CALL, ...travel('A02'), CALL]);
    expect(again.added).toEqual([]);
  });

  it('time opens nothing, in any act (R6): a hint ten years on adds no act and no event', () => {
    const s = play(newGame(pub, 0), ACT2_CLUES, 0).state, start = play(newGame(pub, 0), travel('A09')).state; // the opening beat has fired
    for (const st of [start, s]) {
      const o = apply(pub, st, HINT, 1e12);
      expect([o.state.act, o.state.notebook, o.events]).toEqual([st.act, st.notebook, []]);
    }
    expect(pub.acts.some((a) => 'backstopMinutes' in a)).toBe(false);
    expect(actions(pub, s).map((a) => a.type)).not.toContain('tick');
  });

  it('R2: Poirot stays in the last room he was called to; the meow brings him; already there, nothing changes', () => {
    const start = newGame(pub, 0);
    expect(characterArea(pub, start, 'poirot')).toBe(start.area); // the night starts with him beside the cat
    const s = play(start, travel('A01')).state;
    expect(s.poirot).toBe('A09');
    expect(has(s, CALL)).toBe(true);
    const o = apply(pub, s, CALL, 0);
    expect([o.state.poirot, o.refused]).toEqual(['A01', undefined]);
    expect(has(o.state, CALL)).toBe(false); // he is here: no meow to offer
    expect(apply(pub, o.state, CALL, 0).state).toEqual(o.state);
  });

  it('R2: Poirot is busy where a private scene waits, during an event, and where he may not enter; the meow is refused with the reason', () => {
    const lib: GameState = { ...newGame(pub, 0), act: 2, area: 'A06', notebook: ['E05'] }; // S2 waits in the library
    expect(sceneWaiting(pub, lib)?.id).toBe('S2');
    expect(poirotBusy(pub, lib)).toBe('scene');
    const o = apply(pub, lib, CALL, 0);
    expect([o.refused, o.state, o.added]).toEqual(['scene', lib, []]);
    expect(actions(pub, lib, { coreOnly: true })).not.toContainEqual(CALL); // the solver never sends a refused meow
    expect(actions(pub, lib)).toContainEqual(CALL); // the client may, and gets the reason
    const heard = apply(pub, lib, { type: 'overhear', scene: 'S2' }, 0).state;
    expect([poirotBusy(pub, heard), apply(pub, heard, CALL, 0).state.poirot]).toEqual([undefined, 'A06']);
    expect(poirotBusy(pub, heard, true)).toBe('event'); // the client is playing EV1's sounds or EV2's boots
    expect(poirotBusy(pub, { ...newGame(pub, 0), area: 'A03' })).toBe('door'); // Cynthia's room, bolted
    expect(poirotBusy(pub, { ...newGame(pub, 0), area: 'A02' })).toBe('door'); // Emily's room before the keys
  });

  it('R5: Poirot standing in the room where EV2 happens steps out to the hall when act 4 opens', () => {
    const s: GameState = { ...newGame(pub, 0), act: 3, area: 'A08', poirot: 'A02', notebook: ['JC1', 'E42', 'E29', 'E31'], flags: ['EV1'] };
    const o = apply(pub, s, HINT, 0);
    expect(o.events).toContain('EV2');
    expect(o.state.poirot).toBe('A01');
  });

  it('R4: when act 3 opens in the kitchen with Poirot there, he goes to the hall, so S5 plays for the cat at once', () => {
    const s: GameState = { ...newGame(pub, 0), act: 2, area: 'A07', poirot: 'A07', notebook: ['JC1', 'E31', 'E23', 'DO3'] };
    const o = apply(pub, s, HINT, 0);
    expect(o.events).toContain('EV1');
    expect(o.state.poirot).toBe('A01');
    expect(has(o.state, { type: 'overhear', scene: 'S5' })).toBe(true);
    // An act that leaves his room quiet does not move him.
    const quiet: GameState = { ...newGame(pub, 0), act: 1, area: 'A02', poirot: 'A02', notebook: ['JC1', 'E14', 'E11'] };
    expect(apply(pub, quiet, use('E05', 'sniff'), 0).state.poirot).toBe('A02');
  });

  it('the cat reads: a document found alone goes in the notebook at once, its facts with it (Gloria, 2026-12-18 06:51)', () => {
    const s = play(newGame(pub, 0), [...travel('A09', 'A01'), CALL, { type: 'topic', speaker: 'john', line: 'JC1' }, ...travel('A01')]).state;
    const up = play(s, [...travel('A02'), use('E14', 'jump')]);
    expect(up.state.poirot).not.toBe('A02');
    expect([up.added, up.state.notebook.includes('E14')]).toEqual([['E14'], true]);
    expect(evaluate({ found: 'E14' }, up.state)).toBe(true);
    expect(glow(pub, up.state, 'E14')).toBe('off');
    expect(apply(pub, up.state, CALL, 0).added).not.toContain('E14'); // Poirot's coming reads nothing
    // A clue that is not a document goes in the notebook at once, Poirot or not.
    expect(play(s, [...travel('A02'), use('E11', 'sniff')]).added).toEqual(['E11']);
  });

  it('R4: a private scene is offered only while Poirot is away; S4 plays with him there', () => {
    const lib: GameState = { ...newGame(pub, 0), act: 2, area: 'A06', notebook: ['E05'] };
    const overhear: Action = { type: 'overhear', scene: 'S2' };
    expect(has(lib, overhear)).toBe(true);
    expect(has({ ...lib, poirot: 'A06' }, overhear)).toBe(false);
    const garden: GameState = { ...newGame(pub, 0), act: 3, area: 'A08', poirot: 'A08', flags: ['EV1'] };
    expect(has(garden, { type: 'overhear', scene: 'S4' })).toBe(true);
    expect(sceneWaiting(pub, garden)).toBeUndefined();
  });

  it('R1: Poirot asks and shows only with the cat; the core shows are the ones a person reacts to (DB7, DB4, LC6)', () => {
    const lib: GameState = { ...newGame(pub, 0), act: 2, area: 'A06', notebook: ['E14', 'E11', 'E05', 'S2'] };
    expect(actions(pub, lib).some((a) => a.type === 'topic' || a.type === 'show')).toBe(false);
    const withHim = { ...lib, poirot: 'A06' };
    const shows = actions(pub, withHim, { coreOnly: true }).filter((a) => a.type === 'show');
    expect(shows).toEqual([{ type: 'show', item: 'E11', to: 'bauerstein' }, { type: 'show', item: 'E14', to: 'bauerstein' }]);
    expect(actions(pub, withHim).filter((a) => a.type === 'show')).toEqual(shows); // no empty shows: only items someone reacts to (Gloria, 2026-12-18)
    const o = play(withHim, [{ type: 'show', item: 'E14', to: 'bauerstein' }, { type: 'show', item: 'E11', to: 'bauerstein' }]);
    expect(o.added).toEqual(expect.arrayContaining(['DB7', 'DB4']));
  });

  it('Show: no show once its reaction is already heard (DB7 asked as a topic first)', () => {
    const asked: GameState = { ...newGame(pub, 0), act: 2, area: 'A06', poirot: 'A06', notebook: ['E14', 'E11', 'E05', 'S2', 'DB7'] };
    const shows = actions(pub, asked).filter((a) => a.type === 'show');
    expect(shows).toEqual([{ type: 'show', item: 'E11', to: 'bauerstein' }]);
  });

  it('decision 9: the cat smells a person, with or without Poirot, and the smell is a notebook entry by state', () => {
    const garden: GameState = { ...newGame(pub, 0), act: 3, area: 'A08', flags: ['EV1'] };
    expect(has(garden, { type: 'smell', person: 'evie' })).toBe(true);
    const before = apply(pub, garden, { type: 'smell', person: 'evie' }, 0);
    expect(before.added).toEqual(['smell:evie:0']);
    const after = apply(pub, { ...garden, notebook: ['S4'] }, { type: 'smell', person: 'evie' }, 0);
    expect(after.added).toEqual(['smell:evie:1']);
    expect(smellEntry(pub, 'smell:evie:1')!.text).toContain('bay rum');
    expect(smellEntry(pub, 'E14')).toBeUndefined();
    expect(describeCond({ found: 'smell:evie:1' }, pub)).toBe('after smelling Evie');
    expect(has(garden, { type: 'smell', person: 'manning' })).toBe(false); // nothing to smell
  });

  it('decision 10: a clue glows until it is in the notebook with its current state seen, and again for a new state', () => {
    const s: GameState = { ...newGame(pub, 0), area: 'A10' };
    expect(glow(pub, s, 'E36')).toBe('bright');
    const seen = apply(pub, s, use('E36', 'squeeze'), 0).state;
    expect(glow(pub, seen, 'E36')).toBe('off');
    const planted = { ...seen, act: 3, flags: [...seen.flags, 'EV1'] };
    expect(glow(pub, planted, 'E36')).toBe('bright'); // the drawer changed: look again
    expect(glow(pub, apply(pub, planted, use('E36', 'squeeze'), 0).state, 'E36')).toBe('off');
    expect(glow(pub, { ...s, notebook: ['JC1'] }, 'JC1')).toBe('off'); // not a clue: never stuck bright
  });

  it('decision 15: Hint with Poirot here is the hint; away, the meow and then the hint; busy, the reason and the hint waits', () => {
    const s = newGame(pub, 0);
    expect(hintPlan(pub, s)).toEqual([HINT]);
    expect(hintPlan(pub, { ...s, area: 'A10' })).toEqual([CALL, HINT]);
    expect(hintPlan(pub, { ...s, act: 2, area: 'A06', notebook: ['E05'] })).toBe('scene');
    expect(hintPlan(pub, s, true)).toBe('event');
  });

  it('Evie is off the map until EV1, then in the garden for good (R5, R7); Alfred is off the map while EV2 runs', () => {
    const s = newGame(pub, 0);
    expect(characterArea(pub, s, 'evie')).toBe('');
    const ev1 = { ...s, act: 3, flags: ['EV1'] };
    expect(characterArea(pub, ev1, 'evie')).toBe('A08');
    expect(characterArea(pub, { ...ev1, notebook: ['EH1', 'EH3'] }, 'evie')).toBe('A08'); // talk never moves her
    expect(characterArea(pub, s, 'john')).toBe('A01');
    expect([characterArea(pub, s, 'alfred'), characterArea(pub, ev1, 'alfred')]).toEqual(['A05', 'A04']);
    const ev2 = { ...ev1, act: 4, flags: ['EV1', 'EV2'] };
    expect(characterArea(pub, ev2, 'alfred')).toBe(''); // busy upstairs with the despatch-case
    expect(characterArea(pub, { ...ev2, notebook: ['PO4'] }, 'alfred')).toBe('A04'); // back once the event ends
  });

  it('describe turns a gate into words', () => {
    expect(describeCond({ found: 'JC1' }, pub)).toBe(`after John talks about "Who has the keys to Emily's rooms?"`);
    expect(describeCond({ all: [{ found: 'E14' }, { any: [{ act: 2 }, { here: 'A02' }] }] }, pub))
      .toBe('after finding "The tonic bottle" and (from act 2 or in Emily\'s bedroom, with Alfred\'s room)');
    expect(describeCond({ all: [] }, pub)).toBe('always');
    expect(describeCond({ all: [{ act: 4 }, { not: { here: 'A02' } }, { not: { found: 'E17' } }] }, pub))
      .toBe('from act 4 unless in Emily\'s bedroom, with Alfred\'s room or after finding "The torn letter"');
  });
});
