import { describe, expect, it } from 'vitest';
import { apply, chainDone, newGame, nextHint } from '../src/shared/engine.ts';
import { corePath } from '../src/shared/solver.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();
const last = Math.max(...pub.acts.map((a) => a.n));

describe('hints along the core path', () => {
  it('while the next act is still closed, Hint always names a stuck point, never "You are doing well"', () => {
    let s = newGame(pub, 0);
    const silent: string[] = [];
    for (const [i, a] of [...corePath(pub), undefined].entries()) {
      if (s.act < last && !nextHint(pub, s, 0)) silent.push(`step ${i}, act ${s.act}, before ${JSON.stringify(a)}`);
      if (a) s = apply(pub, s, a, 0).state;
    }
    expect(silent).toEqual([]);
  });

  it('in act 1 with the keys and the bottle but not the rest of the act 2 gate, Hint points to the tray, the box and the coffee', () => {
    // corePath finds the bottle last, so it never stands in this gap; a player can.
    const s = { ...newGame(pub, 0), notebook: ['JC1', 'E14'] };
    expect(nextHint(pub, s, 0)?.id).toBe('act-2');
  });
});

describe('what a hint points at (step 5.7)', async () => {
  const { hintTargets, pointedAt } = await import('../src/client/panels/model.ts');
  const hint = (id: string) => pub.hints.find((h) => h.id === id)!;

  it('a hint points at the items its condition waits for, never at a line', () => {
    expect(hintTargets(pub, hint('bottle'))).toEqual(['E14']);
    expect(hintTargets(pub, hint('bedroom'))).toEqual([]); // JC1 is John's line, not a thing in the room
  });

  it('the soft hint points at nothing; after "Ask again" the item glows until it is found', () => {
    const s = newGame(pub, 0);
    const keys = { ...s, notebook: ['JC1'] }; // the bottle hint waits for the keys (S3: never into the locked bedroom)
    expect(pointedAt(pub, { ...keys, hintsUsed: ['bottle:soft'] })).toEqual([]);
    expect(pointedAt(pub, { ...keys, hintsUsed: ['bottle:soft', 'bottle:firm'] })).toEqual(['E14']);
    expect(pointedAt(pub, { ...keys, hintsUsed: ['bottle:soft', 'bottle:firm'], notebook: ['JC1', 'E14'] })).toEqual([]);
  });
});

// Stage 8 (play-order-fix-list.md, "Hint priority"): something calling, the act's missing gate clue, the chain nearest done, then one more document.
describe('hint priority (stage 8)', () => {
  const ids = pub.hints.map((h) => h.id);
  const at = (id: string) => ids.indexOf(id);
  it('the groups come in order: calling, gate, chain, last document, act 4 thinking, Solve', () => {
    const groups = [['overhead', 'visitor', 'vases', 'arrival', 'scene-S1', 'scene-S2', 'scene-S3', 'scene-S4', 'scene-S5'],
      ['bedroom', 'madame-room', 'bottle', 'act-2', 'who-had-bottle', 'blotter', 'quarrel-four', 'quarrel', 'act-3', 'planted', 'act-4'],
      pub.hints.filter((h) => (h as { chain?: string }).chain).map((h) => h.id), ['last-document'],
      ids.filter((id) => id.startsWith('think-')), ['accusation']];
    for (let g = 1; g < groups.length; g++) expect(Math.max(...groups[g - 1].map(at)), String(g)).toBeLessThan(Math.min(...groups[g].map(at)));
    expect(groups.flat().sort()).toEqual([...ids].sort());
  });
  it('every chain of the design breakdown (tab 4) has a hint, and each chain hint names a known chain', () => {
    const chains = pub.hints.map((h) => (h as { chain?: string }).chain).filter(Boolean);
    expect([...new Set(chains)].sort()).toEqual(['alfred', 'bromide', 'evie', 'love', 'monday', 'money', 'tonic', 'two']);
  });
  it('a waiting scene comes before the missing gate clue', () => {
    const s = { ...newGame(pub, 0), act: 2, notebook: ['JC1', 'E14', 'E11', 'E05'] };
    expect(nextHint(pub, s, 0)?.id).toBe('scene-S1');
  });
  it("after the motor on the drive, Hint first sends the cat to Evie", () => {
    const s = { ...newGame(pub, 0), act: 3, flags: [...newGame(pub, 0).flags, 'EV1'], notebook: ['JC1', 'S1', 'S2', 'S3'] };
    expect(nextHint(pub, s, 0)?.id).toBe('arrival');
  });
  it('a reused hint keeps its words, so its recording stays', () => {
    expect(pub.hints.find((h) => h.id === 'bedroom')).toMatchObject({ soft: 'The family has the keys, I think.', firm: 'John was given the keys. Let us ask him.' });
  });
});

describe('chain hints rank by how near each chain is to done (play-order fix list, hint priority)', () => {
  it('chainDone is the share of its found ids in the notebook', () => {
    const s = newGame(pub, 0);
    expect(chainDone(pub, s, 'tonic')).toBe(0);
    const ids = [...new Set(pub.hints.filter((h) => h.chain === 'tonic').flatMap((h) => [...JSON.stringify(h.when).matchAll(/"found":"([^"]+)"/g)].map((m) => m[1])))];
    expect(ids.length).toBeGreaterThan(1);
    expect(chainDone(pub, { ...s, notebook: ids.slice(0, 1) }, 'tonic')).toBeCloseTo(1 / ids.length);
    expect(chainDone(pub, { ...s, notebook: ids }, 'tonic')).toBe(1);
  });
});
