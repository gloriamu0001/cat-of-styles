// Room feel (plan stage 2: 2.1, 2.3, 2.8, 2.5): the pure rules behind one click.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { oneAnimation } from '../src/client/cat/mood.ts';
import type { Step } from '../src/client/movement.ts';
import { postAll } from '../src/client/rooms.ts';
import { clickBeside } from '../src/client/ui/beside.ts';
import { EventEmitter } from 'node:events';
import { actions, apply, newGame } from '../src/shared/engine.ts';
import { corePath } from '../src/shared/solver.ts';
import { loadContent } from '../src/shared/validate.ts';

const walk: Step = { kind: 'walk', path: [{ x: 500, y: 900 }] };
const sniff: Step = { kind: 'sniff', at: { x: 500, y: 900 } };
const jump: Step = { kind: 'jump', jump: { from: { x: 500, y: 900 }, to: { x: 600, y: 600 }, facing: 1 } };

describe('one animation per click (2.3)', () => {
  it('drops the approach sniff when an ability plays its own animation', () => {
    expect(oneAnimation([walk, sniff], ['sniff', 'inspect'])).toEqual({ steps: [walk], shots: ['sniff', undefined] });
  });
  it('keeps the approach sniff when no ability has an animation', () => {
    expect(oneAnimation([walk, sniff], ['inspect', 'listen'])).toEqual({ steps: [walk, sniff], shots: [undefined, undefined] });
  });
  it('a jump onto the ledge is the "Jump up": the ability does not hop again', () => {
    expect(oneAnimation([walk, jump], ['jump', 'sniff'])).toEqual({ steps: [walk, jump], shots: [undefined, 'sniff'] });
  });
  it('without a walk (already there) every ability plays', () => {
    expect(oneAnimation([], ['jump', 'paw'])).toEqual({ steps: [], shots: ['jump', 'paw'] });
  });
});

describe('one click runs every use of an item (2.8)', () => {
  const { pub } = loadContent();
  it('posting all uses in a row notes the item once and merges what they add', async () => {
    let s = newGame(pub, 0);
    let multi = 0;
    for (const a of corePath(pub)) {
      if (a.type === 'use') {
        const uses = actions(pub, s, { coreOnly: true }).filter((x) => x.type === 'use' && x.item === a.item);
        if (uses.length > 1) multi++;
        let cur = s;
        const out = (await postAll(uses, async (u) => { const r = apply(pub, cur, u, 0); cur = r.state; return r; }))!;
        expect(new Set(out.added).size, a.item).toBe(out.added.length); // the item is noted once, whatever the ability
        expect(out.added.includes(a.item), a.item).toBe(!s.notebook.includes(a.item));
        expect(out.state, a.item).toBe(cur);
      }
      s = apply(pub, s, a, 0).state;
    }
    expect(multi).toBeGreaterThan(0);
  });
  it('stops at the first refusal and keeps what came before', async () => {
    const r = (n: number) => ({ added: [`a${n}`], events: [`e${n}`], n });
    const out = await postAll([1, 2, 3], async (n) => { if (n === 3) throw new Error('409'); return r(n); });
    expect(out).toEqual({ added: ['a1', 'a2'], events: ['e1', 'e2'], n: 2 });
    expect(await postAll([1], async () => { throw new Error('offline'); })).toBeUndefined();
  });
});

describe('play-through notes (2.8)', () => {
  it('no "Never mind" and no cat or paw cursor are left in the game', () => {
    const files = readdirSync('src/client', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
    for (const f of files) {
      const text = readFileSync(join('src/client', f), 'utf8');
      expect(text, f).not.toMatch(/'Never mind'|images\/cursor|CAT_CURSOR|PAW_CURSOR/);
    }
    expect(existsSync('assets/images/cursor')).toBe(false);
  });
});

describe('a click beside a card closes it (2.8)', () => {
  // As Phaser does: the object's own pointerup, then the scene's.
  const setup = () => {
    const input = new EventEmitter(), dim = new EventEmitter();
    let closed = 0;
    const off = clickBeside(input, dim, () => { closed++; });
    const up = (onDim: boolean) => { if (onDim) dim.emit('pointerup'); input.emit('pointerup'); };
    return { input, dim, up, off, closed: () => closed };
  };
  it('closes only on a press that began and ended beside the card', () => {
    const c = setup();
    c.up(true); // the end of the click that opened the card
    expect(c.closed()).toBe(0);
    c.dim.emit('pointerdown');
    c.up(true);
    expect(c.closed()).toBe(1);
  });
  it('forgets a press beside the card once any pointer up ends it elsewhere', () => {
    const c = setup();
    c.dim.emit('pointerdown');
    c.up(false); // dragged onto the card and let go there
    c.up(true); // a later up on the dim without its own press
    expect(c.closed()).toBe(0);
    c.dim.emit('pointerdown');
    c.input.emit('pointerupoutside');
    c.up(true);
    expect(c.closed()).toBe(0);
    c.off();
    expect(c.input.listenerCount('pointerup') + c.input.listenerCount('pointerupoutside')).toBe(0);
  });
});
