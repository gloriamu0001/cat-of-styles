import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actions, topicsFor, newGame } from '../src/shared/engine.ts';
import { corePath } from '../src/shared/solver.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();
const SAVE_KEY = 'cat-of-styles:save:v1';
let store: Map<string, string>;

const stub = (s: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) => { (globalThis as any).localStorage = s; };
beforeEach(() => {
  vi.resetModules();
  store = new Map();
  stub({
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, String(v)),
    removeItem: (k) => void store.delete(k),
  });
});
const load = () => import('../src/client/api.ts');

describe('api', () => {
  it('accuse saves the case, so a reload keeps the night decided', async () => {
    const api = await load();
    await api.newNight();
    await api.accuse({ who: ['x'], how: 'a', why: 'b', ending: 'reveal' });
    expect(JSON.parse(store.get(SAVE_KEY)!).accusation).toEqual({ who: ['x'], how: 'a', why: 'b', ending: 'reveal' });
    vi.resetModules();
    expect((await (await load()).getState()).state.accusation.ending).toBe('reveal');
  });
  it('a new night is saved and starts in the start area', async () => {
    const api = await load();
    const r = await api.newNight();
    expect(r.saved).toBe(true);
    expect(r.state.area).toBe((await api.getContent()).intro.startArea);
    expect(r.state.settings.sessionMinutes).toBe(60);
  });

  it('reload keeps the night', async () => {
    const api = await load();
    const first = await api.newNight();
    const a = actions(pub, first.state, { coreOnly: true }).find((x) => x.type === 'travel' || x.type === 'use')!;
    const moved = await api.act(a);
    vi.resetModules();
    const again = await (await load()).getState();
    expect(again.saved).toBe(true);
    expect(again.state.area).toBe(moved.state.area);
    expect(again.state.notebook).toEqual(moved.state.notebook);
  });

  it('an Extra item is refused', async () => {
    const api = await load();
    let r = await api.newNight();
    // Play the core path until an Extra E08 action is on offer (in A02, after the keys).
    const extra = (s: typeof r.state) => actions(pub, s).find((x) => x.type === 'use' && x.item === 'E09');
    for (const a of corePath(pub)) {
      if (extra(r.state)) break;
      r = await api.act(a);
    }
    const e09 = extra(r.state)!;
    expect(e09).toBeDefined();
    expect(actions(pub, r.state, { coreOnly: true })).not.toContainEqual(e09);
    await expect(api.act(e09)).rejects.toThrow(/409/);
  });

  it('resetSave forgets the night', async () => {
    const api = await load();
    await api.newNight();
    api.resetSave();
    const r = await api.getState();
    expect(r.saved).toBe(false);
    expect(r.state.notebook).toEqual([]);
  });

  it('a save of the wrong shape starts fresh', async () => {
    for (const bad of ['{}', '[]', '123', 'null']) {
      vi.resetModules();
      store.set(SAVE_KEY, bad);
      const r = await (await load()).getState();
      expect(r.saved, bad).toBe(false);
      expect(r.state.notebook).toEqual([]);
    }
  });

  it('hint is allowed; there is no clock action any more (R6)', async () => {
    const api = await load();
    await api.newNight();
    await expect(api.act({ type: 'hint' })).resolves.toBeDefined();
    await expect(api.act({ type: 'tick' } as never)).rejects.toThrow(/409/);
  });

  it('an old save (version 1) loads with Poirot beside the cat and its notebook kept', async () => {
    const { poirot: _p, ...old } = { ...newGame(pub, 0), area: 'A06', act: 2, notebook: ['E14', 'JC1'] };
    store.set(SAVE_KEY, JSON.stringify({ ...old, version: 1 }));
    const api = await load();
    const r = await api.getState();
    expect(r.saved).toBe(true);
    expect([r.state.version, r.state.poirot, r.state.notebook]).toEqual([2, 'A06', ['E14', 'JC1']]);
    // Poirot is there, so he talks at once, as he did before the update.
    expect(actions(pub, r.state, { coreOnly: true }).some((a) => a.type === 'topic')).toBe(true);
  });

  it('a meow while Poirot is busy comes back refused and changes nothing; a free one brings him', async () => {
    const api = await load();
    await api.newNight();
    await api.act({ type: 'travel', area: 'A10' });
    const free = await api.act({ type: 'call' });
    expect([free.refused, free.state.poirot]).toEqual([undefined, 'A10']);
    const again = await api.act({ type: 'call' }); // he is here: the meow plays, nothing changes
    expect([again.refused, again.state]).toEqual([undefined, free.state]);
    // A private scene waits in the library (S2 after E05), so Poirot will not come there (R4).
    const { area: _a, ...rest } = free.state;
    store.set(SAVE_KEY, JSON.stringify({ ...rest, area: 'A06', act: 2, notebook: ['E05'] }));
    vi.resetModules();
    const api2 = await load();
    const busy = await api2.act({ type: 'call' });
    expect([busy.refused, busy.state.poirot, busy.added]).toEqual(['scene', 'A10', []]);
  });

  it('Show offers only an item someone reacts to, with Poirot there (R1; no empty shows, Gloria 2026-12-18)', async () => {
    const api = await load();
    await api.newNight();
    store.set(SAVE_KEY, JSON.stringify({ ...newGame(pub, 0), area: 'A06', poirot: 'A06', act: 2, notebook: ['E05', 'E14'] }));
    vi.resetModules();
    const api2 = await load();
    await expect(api2.act({ type: 'show', item: 'E05', to: 'bauerstein' })).rejects.toThrow(/409/); // nobody reacts to it
    await expect(api2.act({ type: 'show', item: 'E14', to: 'bauerstein' })).resolves.toBeDefined(); // DB7
  });

  it('corrupt save starts fresh', async () => {
    store.set(SAVE_KEY, '{not json');
    const r = await (await load()).getState();
    expect(r.saved).toBe(false);
    expect(r.state.notebook).toEqual([]);
  });

  it('no localStorage still plays', async () => {
    const boom = () => { throw new Error('denied'); };
    stub({ getItem: boom, setItem: boom, removeItem: boom });
    const api = await load();
    const r = await api.newNight();
    const a = actions(pub, r.state, { coreOnly: true })[0]!;
    await expect(api.act(a)).resolves.toBeDefined();
  });

  it('the reveal loads every language, so a switch in Settings during it is translated too', async () => {
    const files: Record<string, unknown> = { 'reveal/reveal.json': { blocks: [], fallback: [], files: [] }, 'reveal/i18n/nl.json': { Hi: 'Hoi' }, 'reveal/i18n/zh.json': { Hi: '你好' } };
    vi.stubGlobal('fetch', async (u: string) => {
      const f = Object.keys(files).find((k) => u.endsWith(k));
      return { ok: !!f, status: f ? 200 : 404, json: async () => files[f!] };
    });
    try {
      const api = await load(), i18n = await import('../src/client/i18n.ts');
      await api.loadReveal(); // in English
      i18n.setLanguage('zh');
      expect(i18n.t('Hi')).toBe('你好');
    } finally { vi.unstubAllGlobals(); }
  });

  it('topics are core only', () => {
    const core = new Set(pub.lines.filter((l) => l.tier === 'core').map((l) => l.id));
    for (const c of pub.characters) {
      for (const act of [1, 2, 3, 4]) {
        const s = { ...newGame(pub, 0), act, area: 'A01' };
        for (const id of topicsFor(pub, s, c.id)) expect(core.has(id), id).toBe(true);
      }
    }
  });

  it('shiftClock moves the act start, so time with a panel open does not count', async () => {
    const api = await load();
    const t0 = (await api.newNight()).state.actStartedAt[1];
    api.shiftClock(5000);
    expect((await api.getState()).state.actStartedAt[1]).toBe(t0 + 5000);
    expect(JSON.parse(store.get(SAVE_KEY)!).actStartedAt[1]).toBe(t0 + 5000); // saved
  });

  it('shiftClock without a night does nothing', async () => {
    const api = await load();
    api.shiftClock(5000);
    expect(store.has(SAVE_KEY)).toBe(false);
  });
});
