// Stage 8, play-order fix list: no dead ends, and the twelve gates hold in every reachable state.
// A bounded breadth-first search plus seeded random walks over the pure engine (core actions only, as the
// client sends them), with states hashed so each is checked once. From a sample of states, closure() must still
// reach act 4 and the whole core chain. Each gate is written out here, not read from acts.json, so a content
// change that moves a gate fails this test.
import { describe, expect, it } from 'vitest';
import type { Action, GameState } from '../src/shared/content.ts';
import { actions, apply, characterArea, newGame, sceneWaiting, solveOpen } from '../src/shared/engine.ts';
import { closure, corePath } from '../src/shared/solver.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub, sec } = loadContent();
const BFS_CAP = 4000;
const WALKS = 120;
const WALK_LEN = 400;
const SAMPLE_EVERY = 60;

const key = (s: GameState) => [s.act, s.area, s.poirot, [...s.notebook].sort().join(','), [...s.flags].sort().join(','),
  s.shown.map((x) => `${x.item}>${x.to}`).sort().join(',')].join('|');
const has = (s: GameState, id: string) => s.notebook.includes(id);
const flag = (s: GameState, f: string) => s.flags.includes(f);
const visited = (s: GameState, a: string) => flag(s, `visited:${a}`);
const DOWNSTAIRS = ['A04', 'A05', 'A06', 'A07', 'A08'];
const people = pub.characters.filter((c) => c.id !== 'poirot').map((c) => c.id);
const eventEnds = ['PO4']; // EV2's call ends on PO4 (events.json)

/** Every conclusion has a complete route; a state route (`seen:E07:2`, `E35:planted`) is a flag (S17). */
const routesHeld = (s: GameState) => sec.routes.conclusions.every((c) => c.routes.some((r) => r.every((id) => has(s, id) || flag(s, id))));

/** Every gate that must hold in a single state, reached by `last`. Returns the broken ones. */
function broken(s: GameState, last?: Action): string[] {
  const out: string[] = [];
  const check = (ok: boolean, what: string) => { if (!ok) out.push(what); };
  const two = [has(s, 'E29'), has(s, 'E31'), flag(s, 'E35:planted'), flag(s, 'E36:planted')].filter(Boolean).length >= 2;
  check(visited(s, 'A02') === false || has(s, 'JC1'), 'gate 1: A02 before JC1');
  check(DOWNSTAIRS.every((a) => !visited(s, a)) || s.act >= 2, 'gate 2: downstairs before act 2');
  check(!visited(s, 'A03'), 'gate 3: A03 entered');
  check(s.act < 2 || (has(s, 'E14') && has(s, 'E11') && has(s, 'PO3') && (has(s, 'E13') || has(s, 'E05'))), 'gate 4: act 2 early');
  check(s.act < 3 || (has(s, 'E31') && has(s, 'E23') && has(s, 'DO3')), 'gate 5: act 3 early');
  check(s.act < 4 || (has(s, 'E42') && two), 'gate 6: act 4 early');
  check(!has(s, 'E01') || s.act >= 2, 'gate 7: E01 before act 2');
  check(!has(s, 'PO3') || (visited(s, 'A02') && has(s, 'JC1')), 'gate 8: PO3 before the cat saw A02');
  check(!has(s, 'E17') || flag(s, 'EV2'), 'gate 9: E17 before EV2');
  check(!has(s, 'JC6') || (has(s, 'AL5') && has(s, 'MA3')), 'gate 10: JC6 early');
  check(!has(s, 'S4') || flag(s, 'EV1'), 'gate 11: S4 before EV1');
  // D3 (review fixes): Solve opens only in act 4 with the torn letter and a route to every conclusion.
  check(!solveOpen(s) || (s.act >= 4 && has(s, 'E17') && routesHeld(s)), 'gate 12: Solve open before the torn letter and every route');
  check(flag(s, 'EV1') === (s.act >= 3) && flag(s, 'EV2') === (s.act >= 4), 'events fire with their act');
  // R5 and R7: Evie off the map until EV1, then in the garden; Alfred off the map while EV2 runs.
  check(characterArea(pub, s, 'evie') === (flag(s, 'EV1') ? 'A08' : ''), 'R7: Evie out of place');
  check((characterArea(pub, s, 'alfred') === '') === (flag(s, 'EV2') && !has(s, 'PO4')), 'R5: Alfred on the map during EV2');
  // R2: Poirot only where he may enter.
  check(s.poirot !== 'A03' && (s.poirot !== 'A02' || has(s, 'JC1')), 'R2: Poirot where he may not enter');
  // R4: a private scene never waits unseen in the room where Poirot stands (he leaves for the hall), except right after
  // a topic or a show with the cat there: D2, he finishes the conversation and leaves on the cat's next action.
  const talk = last?.type === 'topic' || last?.type === 'show';
  check(!sceneWaiting(pub, { ...s, area: s.poirot }) || (talk && s.poirot === s.area), 'R4: a scene waits where Poirot stands');
  return out;
}

/** The five Poirot moments ("the cat reads", 2026-12-18): the cat finds everything else; these come only with him. */
const POIROT_ITEMS = ['E15', 'E17', 'E24', 'E25', 'E42'];

/** R1, R4 and the Poirot moments on one move: Poirot asks and opens only where he stands; a private scene plays only while he is away. */
function badMove(a: GameState, act: Action, b: GameState): string[] {
  const out: string[] = [];
  const added = b.notebook.filter((id) => !has(a, id));
  if (act.type === 'topic' && a.poirot !== a.area) out.push('R1: a topic without Poirot');
  if ((act.type === 'topic' || act.type === 'show') && b.poirot !== a.poirot) out.push('D2: Poirot leaves in the middle of a conversation');
  for (const id of added) {
    const mine = POIROT_ITEMS.includes(id) ? pub.evidence.find((e) => e.id === id) : undefined;
    // Poirot is with it, before the move or after it (a call); an act it opens may then send him to the hall.
    if (mine && b.poirot !== mine.area && a.poirot !== mine.area) out.push(`${id} found without Poirot`);
    const sc = pub.scenes.find((x) => x.id === id);
    if (sc && !sc.withPoirot && a.poirot === sc.area) out.push(`R4: ${id} played with Poirot there`);
  }
  return out;
}

/** R7: between two states a person moves only when an act opens, an event fires or an event ends. */
function movedWithoutCause(a: GameState, b: GameState): string[] {
  const cause = a.act !== b.act || ['EV1', 'EV2'].some((e) => flag(a, e) !== flag(b, e)) || eventEnds.some((id) => has(a, id) !== has(b, id));
  return cause ? [] : people.filter((id) => characterArea(pub, a, id) !== characterArea(pub, b, id));
}

// The core actions include the stage 8 ones: the meow (call), smells and the shows a person reacts to (R1, R2, decision 9).
const moves = (s: GameState): Action[] => actions(pub, s, { coreOnly: true });
const step = (s: GameState, a: Action) => apply(pub, s, a, 0).state;

function explore() {
  const seen = new Map<string, GameState>();
  const errors: string[] = [];
  const visit = (from: GameState | undefined, s: GameState, how: string, a?: Action) => {
    if (from && a) for (const e of badMove(from, a, s)) errors.push(`${e} (on ${how})`);
    const k = key(s);
    if (seen.has(k)) return false;
    seen.set(k, s);
    for (const e of broken(s, a)) errors.push(`${e} (after ${how})`);
    if (from) for (const id of movedWithoutCause(from, s)) errors.push(`R7: ${id} moved on ${how}`);
    return true;
  };
  // The opening beat fires on the first apply, so start from the state after the first move.
  const start = newGame(pub, 0);
  visit(undefined, start, 'start');
  const queue: GameState[] = [start];
  while (queue.length && seen.size < BFS_CAP) {
    const s = queue.shift()!;
    for (const a of moves(s)) {
      const n = step(s, a);
      if (visit(s, n, JSON.stringify(a), a)) queue.push(n);
    }
  }
  // Seeded random walks reach deep states (acts 3 and 4) that the breadth-first frontier does not. Each walk
  // starts at a random point of the core path, then moves at random, preferring moves that find something new.
  let seed = 8;
  const rand = (n: number) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % n; };
  const path = corePath(pub);
  const ends: GameState[] = [];
  for (let w = 0; w < WALKS; w++) {
    let s = start;
    const prefix = path.slice(0, rand(path.length));
    for (const a of prefix) s = step(s, a);
    visit(undefined, s, 'a core path prefix', prefix.at(-1));
    for (let i = 0; i < WALK_LEN; i++) {
      const list = moves(s);
      if (!list.length) { errors.push(`dead end: no move at ${key(s)}`); break; }
      const fresh = list.filter((a) => a.type !== 'travel' && !has(s, a.type === 'use' ? a.item : a.type === 'topic' ? a.line : a.type === 'overhear' ? a.scene : ''));
      const pick = fresh.length && rand(3) ? fresh : list;
      const a = pick[rand(pick.length)];
      const n = step(s, a);
      visit(s, n, JSON.stringify(a), a);
      s = n;
      if (w % 3 === 0 && i === WALK_LEN / 2) ends.push(s);
    }
    ends.push(s);
  }
  return { seen, errors, ends };
}

describe('no dead ends, every gate holds (stage 8 play order)', () => {
  const { seen, errors, ends } = explore();
  const states = [...seen.values()];

  it('explores a broad set of reachable states, in every act', () => {
    expect(seen.size).toBeGreaterThan(BFS_CAP);
    expect(new Set(states.map((s) => s.act))).toEqual(new Set([1, 2, 3, 4]));
  });

  it('no reachable state breaks a gate, and nobody moves without an act or an event (R5, R7)', () => {
    expect([...new Set(errors)].slice(0, 20)).toEqual([]);
  });

  it('from every sampled state the case can still be finished: act 4 and the whole core chain', () => {
    const chain = sec.solution.coreChain;
    const sample = [...states.filter((_, i) => i % SAMPLE_EVERY === 0), ...ends];
    const stuck = sample.flatMap((s) => {
      const end = closure(pub, s, { coreOnly: true });
      const missing = chain.filter((id) => !has(end, id));
      return end.act === 4 && !missing.length && solveOpen(end) ? [] : [`act ${end.act}, missing ${missing.join(' ')} from ${key(s).slice(0, 80)}`];
    });
    expect(sample.length).toBeGreaterThan(100);
    expect(stuck.slice(0, 5)).toEqual([]);
  });

  it('time opens nothing: every move gives the same result ten hours later (R6: no act timers, no clock action)', () => {
    for (const s of states.filter((_, i) => i % (SAMPLE_EVERY * 5) === 0)) {
      for (const a of moves(s)) {
        const [now, later] = [apply(pub, s, a, 0), apply(pub, s, a, 10 * 60 * 60_000)];
        expect([later.added, later.events, later.state.act]).toEqual([now.added, now.events, now.state.act]);
      }
    }
  });

  it('the meow, smells and Show are among the moves explored', () => {
    const types = new Set(states.flatMap((s) => moves(s).map((a) => a.type)));
    expect([...types].sort()).toEqual(['call', 'overhear', 'show', 'smell', 'topic', 'travel', 'use']);
  });

  it('the check itself catches a broken gate', () => {
    const bad = { ...newGame(pub, 0), act: 2, notebook: ['E14'], flags: ['visited:A02', 'visited:A03'], poirot: 'A03' };
    expect(broken(bad)).toEqual(expect.arrayContaining(['gate 1: A02 before JC1', 'gate 3: A03 entered', 'gate 4: act 2 early',
      'R2: Poirot where he may not enter']));
    const alone = { ...newGame(pub, 0), act: 2, area: 'A04', poirot: 'A01', notebook: ['JC1', 'PO3', 'E15'] };
    expect(badMove(alone, { type: 'use', item: 'E24', ability: 'poirot' }, { ...alone, notebook: [...alone.notebook, 'E24'] })).toEqual(['E24 found without Poirot']);
    const there = { ...newGame(pub, 0), act: 2, area: 'A06', poirot: 'A06', notebook: ['E05'] };
    expect(badMove(there, { type: 'overhear', scene: 'S2' }, apply(pub, there, { type: 'overhear', scene: 'S2' }, 0).state)).toEqual(['R4: S2 played with Poirot there']);
  });
});

describe('every Timeline row rests on core content (stage 8, R9)', () => {
  const coreIds = new Set([...pub.evidence, ...pub.lines, ...pub.scenes].filter((x) => x.tier === 'core').map((x) => x.id));
  const beatIds = new Set(pub.beats.flatMap((b) => [...b.lines, ...(b.adds ?? [])]));
  const ok = (id: string) => id === 'intro' || coreIds.has(id) || beatIds.has(id) || id in pub.events;
  // LC6 is Lawrence's answer when shown the bromide box: a Show reaction, made core by lane L4.
  const SHOW_REACTIONS = ['LC6'];

  it('each row opens on core content, the opening, a beat or an event', () => {
    expect(pub.timeline.flatMap((r) => r.opens.filter((id) => !ok(id) && !SHOW_REACTIONS.includes(id)).map((id) => `${r.when}: ${id}`))).toEqual([]);
  });

  it('each statement is core content, a beat or a Show reaction', () => {
    expect(pub.timeline.flatMap((r) => (r.says ?? []).filter((x) => !ok(x.id) && !SHOW_REACTIONS.includes(x.id)).map((x) => `${r.when}: ${x.id}`))).toEqual([]);
  });
});

describe('R4: Poirot leaves a room where a private scene starts waiting', () => {
  // The fresh review's case: in act 2 Poirot stays in the library (A06) while the cat finds E05 upstairs alone. S2 now
  // waits in the library; with Poirot there it could never play and no notice would point at it.
  it('sends him to the hall when the scene becomes ready, not only when an act opens', () => {
    const s0 = newGame(pub, 0);
    const s: GameState = { ...s0, act: 2, area: 'A02', poirot: 'A06', notebook: [...s0.notebook, 'E05'] };
    expect(step(s, { type: 'travel', area: 'A01' }).poirot).toBe('A01');
  });
});
