// Step 4.3, the reasoning hint tier, and step 4.4, the hint glow.
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/client/api.ts', () => ({ act: vi.fn(async () => ({ added: [], events: [] })), latestState: vi.fn() }));
vi.mock('../src/client/scenes/Event.ts', () => ({ sound: vi.fn() }));
vi.mock('../src/client/scenes/Room.ts', () => ({ redraw: vi.fn(), tell: vi.fn() }));
vi.mock('../src/client/panels/model.ts', () => ({ PLAY_SCENES: ['Room'] }));

import type * as Phaser from 'phaser';
import { latestState } from '../src/client/api.ts';
import { glowReset, hintGlow } from '../src/client/glow.ts';
import { startClock } from '../src/client/pace.ts';
import type { GameState, PublicContent } from '../src/shared/content.ts';
import { apply, clearerLeft, hintLevels, newGame, nextHint, routeLeaf } from '../src/shared/engine.ts';
import { corePath } from '../src/shared/solver.ts';
import { loadContent } from '../src/shared/validate.ts';
import { normalise, phraseLeaks, windowLeaks } from './spoilerScan.ts';

const { pub, sec } = loadContent();
const press = (p: PublicContent, s: GameState) => apply(p, s, { type: 'hint' }, 0).state;
// The act 4 hints: one per conclusion (`think-…`), then `accusation`, which points to Solve.
const act4 = pub.hints.filter((h) => h.id.startsWith('think-') || h.id === 'accusation');
const reasoning = [...pub.hints.flatMap((h) => (h.reason ? [h.reason] : [])), ...act4.flatMap((h) => [h.soft, h.firm])];

describe('nextHint order', () => {
  const two: PublicContent = { ...pub, hints: [
    { id: 'a', when: { act: 1 }, soft: 'a soft', firm: 'a firm', reason: 'a reason' },
    { id: 'b', when: { act: 1 }, soft: 'b soft', firm: 'b firm' },
  ] };

  it('plays soft, firm, then reason; then the next open hint; once all are heard, the first repeats its last level', () => {
    let s = newGame(two, 0);
    const heard: string[] = [];
    for (let i = 0; i < 7; i++) {
      const h = nextHint(two, s, 0)!;
      heard.push(`${h.id}:${h.level}`);
      s = press(two, s);
    }
    expect(heard).toEqual(['a:soft', 'a:firm', 'a:reason', 'b:soft', 'b:firm', 'a:reason', 'a:reason']);
  });

  it('"Ask again for a clearer one" is offered only while the same hint has a level left', () => {
    let s = newGame(two, 0);
    const offers: boolean[] = [];
    for (let i = 0; i < 5; i++) {
      const after = press(two, s);
      offers.push(clearerLeft(two, s, after));
      s = after;
    }
    // a soft -> a firm, a firm -> a reason, a reason -> b (another hint), b soft -> b firm, b firm -> a reason (repeat)
    expect(offers).toEqual([true, true, false, true, false]);
  });
});

describe('act 4 reasoning hints', () => {
  it('one hint per conclusion in routes.json, in order, open in act 4 once the player holds one of its routes', () => {
    const think = act4.slice(0, -1);
    expect(think.map((h) => h.when)).toEqual(sec.routes.conclusions.map((c) => ({
      all: [{ act: 4 }, { any: c.routes.map((r) => ({ all: r.map(routeLeaf) })) }], // a state route is a flag (S17)
    })));
  });

  it('the last act 4 hint is open once Solve is (D3) and points to Solve', () => {
    const last = act4.at(-1)!;
    expect(pub.hints.at(-1)).toBe(last);
    expect(last.when).toEqual({ flag: 'solve-ready' });
    expect(last.firm).toMatch(/\bSolve\b/);
  });

  it('every hint level, each reason and every act 4 hint included, is heard in core play', () => {
    const heard = new Set<string>();
    const ask = (s: GameState) => { // ask over and over on a copy, as a stuck player would
      for (let i = 0; i < 3 * pub.hints.length; i++, s = press(pub, s)) {
        const h = nextHint(pub, s, 0);
        if (h) heard.add(`${h.id}:${h.level}`);
      }
    };
    let s = newGame(pub, 0);
    let letter: GameState | undefined;
    for (const a of [...corePath(pub), undefined]) {
      ask(s);
      if (a) s = apply(pub, s, a, 0).state;
      if (!letter && s.notebook.includes('E17')) letter = s;
    }
    // Core clues in another order than corePath's (hints.test.ts does the same): the bottle before the act 2 gate,
    // and the torn letter before the roll-top desk and the parcel book.
    ask({ ...newGame(pub, 0), notebook: ['JC1', 'E14'] });
    ask({ ...letter!, notebook: letter!.notebook.filter((x) => x !== 'E25' && x !== 'E31') });
    const all = pub.hints.flatMap((h) => hintLevels(h).map((l) => `${h.id}:${l}`));
    expect(all.filter((x) => !heard.has(x))).toEqual([]);
  });

  it('no reasoning text names a culprit, states a conclusion or leaks a spoiler', () => {
    const names = sec.solution.who.flatMap((id) => [id, ...pub.characters.find((c) => c.id === id)!.name.split(' ')]).map((n) => n.toLowerCase());
    const text = normalise(reasoning);
    expect(names.filter((n) => text.includes(` ${n}`))).toEqual([]);
    expect(/\bE\.H\./.test(reasoning.join(' '))).toBe(false);
    expect(sec.routes.conclusions.map((c) => c.conclusion.toLowerCase()).filter((c) => text.includes(c))).toEqual([]);
    expect(windowLeaks(text, sec)).toEqual([]);
    expect(phraseLeaks(text, sec)).toEqual([]);
  });
});

describe('the hint glow', () => {
  afterEach(() => vi.useRealTimers());

  it('lights after 3 minutes of play with no new find; a find or a hint asked puts it out', async () => {
    vi.useFakeTimers();
    let state: GameState = { ...newGame(pub, 0), notebook: ['JC1'] };
    vi.mocked(latestState).mockImplementation(() => state);
    const scene = { busy: false, sys: { settings: { key: 'Room' }, isActive: () => true } };
    startClock({ scene: { getScenes: () => [scene] } } as unknown as Phaser.Game, pub);
    glowReset();
    await vi.advanceTimersByTimeAsync(1000); // the first second notes the notebook
    await vi.advanceTimersByTimeAsync(179_000);
    expect(hintGlow()).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(hintGlow()).toBe(true);
    state = { ...state, notebook: ['JC1', 'E14'] }; // a new find
    await vi.advanceTimersByTimeAsync(1000);
    expect(hintGlow()).toBe(false);
    await vi.advanceTimersByTimeAsync(180_000);
    expect(hintGlow()).toBe(true);
    glowReset(); // a hint asked (askPoirot)
    expect(hintGlow()).toBe(false);
    await vi.advanceTimersByTimeAsync(179_000);
    expect(hintGlow()).toBe(false);
  });
});
