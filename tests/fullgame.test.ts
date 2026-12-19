import { beforeEach, describe, expect, it, vi } from 'vitest';
import { corePath } from '../src/shared/solver.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();

describe('full game', () => {
  beforeEach(() => {
    vi.resetModules();
    const m = new Map<string, string>();
    (globalThis as any).localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  });

  it('a whole night through the API', async () => {
    const api = await import('../src/client/api.ts');
    let r = await api.newNight();
    const path = corePath(pub);
    for (const a of path) {
      r = await api.act(a).catch((e) => { throw new Error(`${e} on ${JSON.stringify(a)} at ${r.state.area} poirot ${r.state.poirot} act ${r.state.act}`); });
      expect(r.refused, JSON.stringify(a)).toBeUndefined(); // the solver meows only when Poirot can come
    }
    expect(r.state.act).toBe(4);
    for (const e of pub.evidence.filter((x) => x.tier === 'core')) expect(r.state.notebook).toContain(e.id);
    // Stage 8: Poirot is called where he is needed, the vases (PO4) and the Show reactions happen.
    expect(path.filter((a) => a.type === 'call').length).toBeGreaterThan(5);
    expect(r.state.notebook).toEqual(expect.arrayContaining(['PO3', 'PO4', 'DB7', 'DB4', 'LC6', 'S4', 'smell:evie:1']));
  });
});
