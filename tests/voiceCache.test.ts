import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/client/assets.ts', () => ({ has: (f: string) => !f.includes('missing'), url: (f: string) => `/base/${f}` }));

describe('voices kept in memory', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.resetModules(); });

  it('plays a voice from its kept copy once fetched, fetches each file once, and drops the oldest past the limit', async () => {
    let n = 0;
    const fetched: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => { fetched.push(u); return { ok: true, blob: async () => new Blob(['x']) }; }));
    const revoked: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${n++}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u: string) => { revoked.push(u); });
    const { keepVoices, voiceUrl } = await import('../src/client/voiceCache.ts');
    expect(voiceUrl('voices/a.mp3')).toBe('/base/voices/a.mp3');
    keepVoices(['voices/a.mp3', 'voices/a.mp3', undefined, 'voices/missing.mp3']);
    await new Promise((r) => setTimeout(r, 0));
    expect(fetched).toEqual(['/base/voices/a.mp3']);
    expect(voiceUrl('voices/a.mp3')).toBe('blob:0');
    keepVoices(Array.from({ length: 48 }, (_, i) => `voices/b${i}.mp3`));
    await new Promise((r) => setTimeout(r, 0));
    expect(revoked).toEqual(['blob:0']);
    expect(voiceUrl('voices/a.mp3')).toBe('/base/voices/a.mp3');
  });

  it('tries a failed file again later and keeps nothing for it', async () => {
    let ok = false;
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok, status: 404, blob: async () => new Blob(['x']) })));
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => 'blob:k');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const { keepVoices, voiceUrl } = await import('../src/client/voiceCache.ts');
    keepVoices(['voices/c.mp3']);
    await new Promise((r) => setTimeout(r, 0));
    expect(voiceUrl('voices/c.mp3')).toBe('/base/voices/c.mp3');
    ok = true;
    keepVoices(['voices/c.mp3']);
    await new Promise((r) => setTimeout(r, 0));
    expect(voiceUrl('voices/c.mp3')).toBe('blob:k');
  });
});
