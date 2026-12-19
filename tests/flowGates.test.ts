// Review fixes, lane A (2026-12-18): the act 1 stall (M1), the Solve gate (M2, D3), Poirot finishing a conversation
// (D2), the hint conditions (S3), routes named by item state (S17) and the reopened items.
import { describe, expect, it } from 'vitest';
import type { Action, GameState } from '../src/shared/content.ts';
import {
  actions, apply, caseWeak, current, evaluate, glow, isNew, missingLink, newGame, nextHint, routeLeaf, solveDue, solveOpen, waitsForPoirot,
} from '../src/shared/engine.ts';
import { corePath } from '../src/shared/solver.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub, sec } = loadContent();
const step = (s: GameState, a: Action) => apply(pub, s, a, 0);
const run = (s: GameState, list: Action[]) => list.reduce((x, a) => step(x, a).state, s);
const held = (s: GameState, id: string) => s.notebook.includes(id) || s.flags.includes(id);
const routesHeld = (s: GameState) => sec.routes.conclusions.every((c) => c.routes.some((r) => r.every((id) => held(s, id))));

/** The act 1 stall (lane A review, M1): John's keys, the cat alone through all of Emily's room, Poirot in the hall. */
function stall(): GameState {
  let s = newGame(pub, 0);
  s = run(s, [{ type: 'travel', area: 'A01' }, { type: 'call' }, { type: 'topic', speaker: 'john', line: 'JC1' }, { type: 'travel', area: 'A02' }]);
  for (let again = true; again;) { // every find in A02 the cat can make alone
    const a = actions(pub, s, { coreOnly: true }).find((x) => x.type === 'use');
    again = !!a;
    if (a) s = step(s, a).state;
  }
  return s;
}

describe('M1: act 1 no longer stalls without a signal', () => {
  const s = stall();

  it('the stall is the one the review found: everything there found, PO3 not heard, Poirot in the hall', () => {
    expect(s.act).toBe(1);
    expect(s.poirot).toBe('A01');
    expect(['E05', 'E07', 'E11', 'E13', 'E14'].filter((id) => !s.notebook.includes(id))).toEqual([]);
    expect(s.notebook).not.toContain('PO3');
  });

  it('Hint, anywhere, first asks to be taken to Madame\'s room and called there (soft, firm, reason)', () => {
    let h = { ...s, area: 'A01' };
    const heard: string[] = [];
    for (let i = 0; i < 4; i++) { const n = nextHint(pub, h, 0)!; heard.push(`${n.id}:${n.level}`); h = step(h, { type: 'hint' }).state; }
    expect(heard).toEqual(['madame-room:soft', 'madame-room:firm', 'madame-room:reason', 'madame-room:reason']);
    expect(pub.hints.find((x) => x.id === 'madame-room')!.firm).toMatch(/call me/);
  });

  it('the despatch-case waits for Poirot until PO3: it glows, and the cat calls him (the desks do the same)', () => {
    expect(waitsForPoirot(pub, s)).toEqual(['E07']);
    expect(glow(pub, s, 'E07')).toBe('bright');
    expect(actions(pub, s).some((a) => a.type === 'use' && a.item === 'E07')).toBe(false); // nothing new to read: the click calls him
    const after = step(s, { type: 'call' }).state;
    expect(after.notebook).toContain('PO3');
    expect(waitsForPoirot(pub, { ...after, poirot: 'A01' })).toEqual([]);
    expect(glow(pub, after, 'E07')).toBe('off');
    expect(after.act).toBe(2);
  });

  it('the despatch-case does not wait before the cat has looked at it (its first state is seen first)', () => {
    const fresh = run(newGame(pub, 0), [{ type: 'travel', area: 'A01' }, { type: 'call' }, { type: 'topic', speaker: 'john', line: 'JC1' }, { type: 'travel', area: 'A02' }]);
    expect(waitsForPoirot(pub, fresh)).toEqual([]);
    expect(actions(pub, fresh).some((a) => a.type === 'use' && a.item === 'E07')).toBe(true);
    expect(pub.cues['locked:E07']?.[0]).toMatchObject({ kind: 'cat' });
  });
});

describe('reopened items report as new again (E07, E16, E35, E36)', () => {
  it('on the core path, each found item on a later state it has not seen glows, is offered and is new', () => {
    let s = newGame(pub, 0);
    const reopenedOnce = new Set<string>();
    for (const a of corePath(pub)) {
      s = step(s, a).state;
      for (const e of pub.evidence.filter((x) => s.notebook.includes(x.id) && x.states.length > 1)) {
        const n = e.states.indexOf(current(e.states, s)!);
        if (s.flags.includes(`seen:${e.id}:${n}`)) continue;
        reopenedOnce.add(e.id);
        expect(isNew(pub, s, e.id), e.id).toBe(true);
        expect(glow(pub, s, e.id), e.id).toBe('bright');
        expect(actions(pub, { ...s, area: e.area }, { coreOnly: true }).some((x) => x.type === 'use' && x.item === e.id), e.id).toBe(true);
      }
    }
    expect([...reopenedOnce].sort()).toEqual(['E07', 'E16', 'E35', 'E36']);
  });
});

// Seeded random walks over the core actions from points on the core path, as tests/deadend.test.ts does.
function walks(n: number, len: number, each: (before: GameState, a: Action, out: ReturnType<typeof step>) => void) {
  let seed = 11;
  const rand = (k: number) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % k; };
  const path = corePath(pub);
  for (let w = 0; w < n; w++) {
    let s = run(newGame(pub, 0), path.slice(0, rand(path.length)));
    for (let i = 0; i < len; i++) {
      const list = actions(pub, s, { coreOnly: true });
      const fresh = list.filter((a) => a.type !== 'travel');
      const pick = fresh.length && rand(3) ? fresh : list;
      const a = pick[rand(pick.length)];
      const out = step(s, a);
      each(s, a, out);
      s = out.state;
    }
  }
}

describe('M2, D3 (the simpler gate): Solve opens at act 4 once the torn letter is found', () => {
  it('acts.json carries the gate: act 4 and the torn letter, no route check (Gloria chose the simpler D3)', () => {
    const gate = pub.acts.find((a) => a.solve)!.solve!;
    expect(gate.needs).toEqual({ all: [{ act: 4 }, { found: 'E17' }] });
    expect((gate as { parts?: unknown }).parts).toBeUndefined();
    expect(JSON.stringify(gate)).not.toMatch(/alfred|evie|Two people|love|money/i);
  });

  it('routes name the state that carries the clue: E07 forced (state 2), E35 and E36 planted', () => {
    const ids = sec.routes.conclusions.flatMap((c) => c.routes.flat());
    expect(ids).not.toContain('E07');
    expect(ids).toEqual(expect.arrayContaining(['seen:E07:2', 'E35:planted', 'E36:planted']));
    expect(ids).not.toContain('E35');
    expect(ids).not.toContain('E36');
  });

  it('on the core path Solve opens once, a step after it is due at the earliest, never with the creak, and with the ready event', () => {
    let s = newGame(pub, 0);
    const ready: number[] = [];
    for (const [i, a] of corePath(pub).entries()) {
      const out = step(s, a);
      if (out.events.includes('ready')) {
        ready.push(i);
        expect(out.events).not.toContain('EV2');
        expect(out.events.some((id) => /^act:/.test(id))).toBe(false);
      }
      expect(out.events.includes('ready')).toBe(solveOpen(out.state) && !solveOpen(s));
      s = out.state;
    }
    expect(ready).toHaveLength(1);
    expect(solveOpen(s)).toBe(true);
    expect(pub.cues['notice:ready']?.[0].text).toBe('Poirot is ready to hear your case. Open Solve when you are.');
    expect(pub.cues['notice:act:4']).toBeUndefined(); // act 4 itself no longer says Solve is ready
  });

  it('in random play Solve never opens without E17 or before act 4, nor in the creak\'s step', () => {
    const bad = new Set<string>();
    let opened = 0, act4Closed = 0;
    walks(60, 300, (before, a, out) => {
      if (solveOpen(out.state)) {
        if (!out.state.notebook.includes('E17') || out.state.act < 4) bad.add(`open early after ${JSON.stringify(a)}`);
      } else if (out.state.act >= 4) act4Closed++;
      if (out.events.includes('ready')) { opened++; if (out.events.includes('EV2')) bad.add('ready with EV2'); }
      if (solveOpen(before) && !solveOpen(out.state)) bad.add('Solve closed again');
    });
    expect([...bad]).toEqual([]);
    expect(opened).toBeGreaterThan(0);
    expect(act4Closed).toBeGreaterThan(0); // act 4 with Solve still greyed happens
  });

  it('before the torn letter, Solve stays greyed in act 4 and Poirot says one link is missing (PO9-wait)', () => {
    let s = newGame(pub, 0);
    for (const a of corePath(pub)) {
      s = step(s, a).state;
      if (s.notebook.includes('E17')) break;
    }
    const before = { ...s, act: 4, notebook: s.notebook.filter((id) => id !== 'E17'), flags: s.flags.filter((f) => f !== 'solve-ready') };
    expect(solveDue(pub, before)).toBe(false);
    expect(caseWeak(pub, before)).toEqual([]);
    expect(missingLink(pub, before)).toBe('PO9-wait');
    expect(solveDue(pub, { ...before, notebook: [...before.notebook, 'E17'] })).toBe(true);
    expect(pub.lines.find((l) => l.id === 'PO9-wait')).toMatchObject({ speaker: 'poirot', tier: 'extra' });
    expect(missingLink(pub, { ...before, flags: [...before.flags, 'solve-ready'] })).toBeUndefined();
  });

  it('S9: the Monday-dose fact has its second source before any answer: the gate needs the torn letter ("to-night instead of last night")', () => {
    expect(pub.evidence.find((e) => e.id === 'E17')!.states[0].text).toMatch(/to-night instead of last night/);
    expect(pub.lines.find((l) => l.id === 'DO5')!.text).toMatch(/missed Monday/);
    expect(solveDue(pub, { ...newGame(pub, 0), act: 4, notebook: sec.solution.coreChain.filter((id) => id !== 'E17'), flags: ['seen:E07:2', 'E35:planted', 'E36:planted'] })).toBe(false);
  });

  it('the Solve hint plays only once Solve is open', () => {
    expect(pub.hints.find((h) => h.id === 'accusation')!.when).toEqual({ flag: 'solve-ready' });
  });
});

describe('D2: Poirot finishes the conversation before he leaves for the hall', () => {
  it('when DO3 opens act 3 in the kitchen he stays for the talk, and walks out on the cat\'s next action', () => {
    let s = newGame(pub, 0), at = -1;
    const path = corePath(pub);
    for (const [i, a] of path.entries()) {
      if (a.type === 'topic' && a.line === 'DO3') { at = i; break; }
      s = step(s, a).state;
    }
    expect(at).toBeGreaterThan(0);
    const talk = step(s, path[at]).state;
    expect(talk.act).toBe(3);
    expect([talk.area, talk.poirot]).toEqual(['A07', 'A07']);
    const more = actions(pub, talk, { coreOnly: true }).find((a) => a.type === 'topic');
    if (more) expect(step(talk, more).state.poirot).toBe('A07'); // another question: still talking
    const out = actions(pub, talk).find((a) => a.type === 'travel')!;
    expect(step(talk, out).state.poirot).toBe('A01'); // S5 waits in the kitchen: he goes to the hall as the talk ends
  });

  it('in random play no topic or show ever moves Poirot', () => {
    const moved = new Set<string>();
    walks(40, 300, (before, a, out) => {
      if ((a.type === 'topic' || a.type === 'show') && out.state.poirot !== before.poirot) moved.add(JSON.stringify(a));
    });
    expect([...moved]).toEqual([]);
  });
});

describe('S3: hints say only what is true at that moment', () => {
  const hint = (id: string) => pub.hints.find((h) => h.id === id)!;
  it('the overhead hint stops once Poirot has found the moved vases (PO4)', () => {
    const s = { ...newGame(pub, 0), act: 4, area: 'A01', flags: ['EV2'], notebook: ['JC1', 'PO4'] };
    expect(evaluate(hint('overhead').when, s)).toBe(false);
    expect(evaluate(hint('overhead').when, { ...s, notebook: ['JC1'] })).toBe(true);
  });

  it('before John hands over the keys, no Hint press points into the locked bedroom', () => {
    let s = newGame(pub, 0);
    for (let i = 0; i < 8; i++) { expect(nextHint(pub, s, 0)!.id).toBe('bedroom'); s = step(s, { type: 'hint' }).state; }
  });

  it('think-two names no purchase, so it holds by any of its routes', () => {
    expect(`${hint('think-two').soft} ${hint('think-two').firm}`).not.toMatch(/buy/i);
  });

  it('the act 2 hint no longer lists the tray, box and stain once they are found', () => {
    const s = { ...newGame(pub, 0), notebook: ['JC1', 'E14', 'E11', 'E13'] };
    expect(evaluate(hint('act-2').when, s)).toBe(false);
    expect(evaluate(hint('act-2').when, { ...s, notebook: ['JC1', 'E14', 'E11'] })).toBe(true);
  });
});
