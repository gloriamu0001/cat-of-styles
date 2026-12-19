import { beforeEach, describe, expect, it, vi } from 'vitest';
let store: Map<string, string>;
beforeEach(() => {
  vi.resetModules();
  store = new Map();
  (globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) };
});

describe('Wait for me', () => {
  it('is off by default, and the switch reads and writes prefs', async () => {
    const prefs = await import('../src/client/prefs.ts');
    expect(prefs.getWaitForMe()).toBe(false);
    prefs.setWaitForMe(true);
    expect(prefs.getWaitForMe()).toBe(true);
    prefs.setWaitForMe(false);
    expect(prefs.getWaitForMe()).toBe(false);
  });
});
