import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ABILITY_STATE, IDLE_AFTER, LAND_MS, Mood, SHOT_MS, SIT_AFTER, SLEEP_AFTER, type CatState } from '../src/client/cat/mood.ts';
import { blend, pose, STRIDE, type Pose } from '../src/client/cat/pose.ts';
import { loadContent } from '../src/shared/validate.ts';

const still = { moving: false, low: false };
const run = (m: Mood, ms: number, drive = still) => {
  let out = m.step(0, drive);
  for (let t = 0; t < ms; t += 16) out = m.step(16, drive);
  return out;
};

describe('cat state choice', () => {
  it('a still cat stands, idles after 8 s, sits after 25 s and sleeps after 60 s', () => {
    expect([IDLE_AFTER, SIT_AFTER, SLEEP_AFTER]).toEqual([8000, 25000, 60000]);
    const m = new Mood();
    expect(m.step(16, still).state).toBe('stand');
    expect(run(m, IDLE_AFTER - 200).state).toBe('stand');
    expect(run(m, 400).state).toBe('idle');
    expect(run(m, SIT_AFTER - IDLE_AFTER).state).toBe('sit');
    expect(run(m, SLEEP_AFTER - SIT_AFTER).state).toBe('sleep');
  });

  it('a click wakes a sleeping cat', () => {
    const m = new Mood();
    expect(run(m, SLEEP_AFTER + 100).state).toBe('sleep');
    m.wake();
    expect(m.step(16, still).state).toBe('stand');
  });

  it('while it talks the cat meows in a loop; walking wins; it stops when told', () => {
    const m = new Mood();
    run(m, SLEEP_AFTER + 100);
    m.talk(true);
    expect(m.step(16, still).state).toBe('meow');
    expect(run(m, SHOT_MS.meow! * 3 + 50).state).toBe('meow');
    expect(m.step(16, { moving: true, low: false }).state).toBe('walk');
    m.talk(false);
    expect(m.step(16, still).state).toBe('stand');
  });

  it('a moving cat walks, and crawls in a gap whether it moves or not', () => {
    const m = new Mood();
    expect(m.step(16, { moving: true, low: false }).state).toBe('walk');
    expect(m.step(16, { moving: true, low: true }).state).toBe('crawl');
    expect(m.step(16, { moving: false, low: true }).state).toBe('crawl');
  });

  it('in the air it jumps with the arc progress, then lands, then stands', () => {
    const m = new Mood();
    expect(m.step(16, { ...still, air: 0 })).toEqual({ state: 'jump', p: 0 });
    expect(m.step(16, { ...still, air: 0.5 })).toEqual({ state: 'jump', p: 0.5 });
    expect(m.step(16, still).state).toBe('land');
    expect(run(m, LAND_MS).state).toBe('stand');
  });

  it('an action plays for its time, then the cat rests again', () => {
    const m = new Mood();
    m.act('sniff');
    const first = m.step(16, still);
    expect(first.state).toBe('sniff');
    expect(first.p).toBeGreaterThan(0);
    expect(first.p).toBeLessThan(0.1);
    expect(run(m, SHOT_MS.sniff! - 100).state).toBe('sniff');
    expect(run(m, 200).state).toBe('stand');
  });

  it('walking cancels an action, and an action wakes a sleeping cat', () => {
    const m = new Mood();
    m.act('meow');
    expect(m.step(16, { moving: true, low: false }).state).toBe('walk');
    expect(m.step(16, still).state).toBe('stand');
    expect(run(m, SLEEP_AFTER + 100).state).toBe('sleep');
    m.act('paw');
    expect(m.step(16, still).state).toBe('paw');
    expect(run(m, SHOT_MS.paw! + 100).state).toBe('stand'); // awake: the rest timer started again
  });

  it('every cat ability in the content maps to a state, except Look and Listen, which play nothing new', () => {
    const used = new Set(loadContent().pub.evidence.flatMap((e) => e.ability));
    expect([...used]).toEqual(expect.arrayContaining(['sniff', 'jump', 'squeeze']));
    for (const a of used) {
      if (a === 'inspect' || a === 'listen') expect(ABILITY_STATE[a], a).toBeUndefined();
      else expect(SHOT_MS[ABILITY_STATE[a]!], a).toBeGreaterThan(0);
    }
    expect(ABILITY_STATE).toEqual({ sniff: 'sniff', lick: 'sniff', jump: 'jump', squeeze: 'crawl', paw: 'paw', knock: 'paw', poirot: 'meow' });
  });
});

// How far two poses lie apart: the largest change of any number in them.
const gap = (a: Pose, b: Pose): number => {
  const flat = (p: Pose) => [p.lids, p.mouth, ...[p.root, ...Object.values(p.parts)].flatMap((q) => [q.x, q.y, q.rot * 100, q.sx * 100, q.sy * 100])];
  const fa = flat(a), fb = flat(b);
  return Math.max(...fa.map((v, i) => Math.abs(v - fb[i])));
};

describe('cat poses', () => {
  const STATES: CatState[] = ['idle', 'walk', 'crawl', 'jump', 'land', 'sniff', 'sit', 'sleep', 'meow', 'paw'];
  const at = (s: CatState, p = 0.5, phase = 0.25, t = 1000) => pose(s, { p, phase, t });

  it('every state is visibly different from idle, and every number is finite', () => {
    for (const s of STATES) {
      const q = at(s);
      expect(JSON.stringify(q)).not.toMatch(/null|NaN/);
      if (s !== 'idle') expect(gap(q, at('idle')), s).toBeGreaterThan(8);
    }
  });

  it('the walk legs follow the distance walked, not the clock', () => {
    expect(gap(at('walk', 0, 0.25, 0), at('walk', 0, 0.25, 5000))).toBeLessThan(1);
    expect(gap(at('walk', 0, 0.25, 0), at('walk', 0, 0.75, 0))).toBeGreaterThan(8); // left paw up, then right paw up
    expect(STRIDE).toBeGreaterThan(0);
  });

  it('meow opens the mouth, sleep closes the eyes, idle keeps them open', () => {
    expect(at('meow', 0.4).mouth).toBeGreaterThan(0.5);
    expect(at('idle').mouth).toBe(0);
    expect(at('sleep').lids).toBe(1);
    expect(at('idle').lids).toBe(0);
  });

  it('a blend starts at the old pose and ends at the new one', () => {
    const a = at('idle'), b = at('sleep');
    expect(blend(a, b, 0)).toEqual(a);
    expect(blend(a, b, 1)).toEqual(b);
    expect(gap(blend(a, b, 0.5), a)).toBeGreaterThan(0);
  });
});
