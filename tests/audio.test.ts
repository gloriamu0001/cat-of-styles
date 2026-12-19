import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { hintVoice, soundFiles, voice } from '../src/client/audio.ts';
import { voiced } from '../src/shared/cues.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();

/** An audio element stand-in: play() resolves, or rejects when `refuse`; fire(name) sends an event. */
function fakeAudio(opts: { duration: number; refuse?: boolean }) {
  const on: Record<string, (() => void)[]> = {};
  let plays = 0;
  const element = {
    duration: opts.duration,
    addEventListener: (name: string, fn: () => void) => { (on[name] ??= []).push(fn); },
    play: () => { plays++; return opts.refuse ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve(); },
    pause: () => undefined,
  } as unknown as HTMLAudioElement;
  return { element, fire: (name: string) => on[name]?.forEach((fn) => fn()), plays: () => plays };
}

describe('voice', () => {
  it('a missing file resolves undefined and makes no audio element', async () => {
    let made = 0;
    expect(await voice('voices/X.mp3', () => false, () => { made++; return {} as HTMLAudioElement; })).toBeUndefined();
    expect(made).toBe(0);
  });
  it('a refused play() resolves undefined', async () => {
    const a = fakeAudio({ duration: 3.5, refuse: true });
    const p = voice('voices/X.mp3', () => true, () => a.element);
    a.fire('loadedmetadata');
    expect(await p).toBeUndefined();
  });
  it('a file that cannot load resolves undefined', async () => {
    const a = fakeAudio({ duration: NaN });
    const p = voice('voices/X.mp3', () => true, () => a.element);
    a.fire('error');
    expect(await p).toBeUndefined();
  });
  it('reports the playing length at 1.2x, pitch kept, and resolves `ended` on the ended event', async () => {
    const a = fakeAudio({ duration: 3.5 });
    let url = '';
    const p = voice('voices/X.mp3', () => true, (u) => { url = u; return a.element; });
    a.fire('loadedmetadata');
    const playing = (await p)!;
    expect(url).toBe('/voices/X.mp3');
    expect(playing.seconds).toBe(3.5 / 1.2); // played 1.2x faster
    expect(a.element.playbackRate).toBe(1.2);
    expect(a.element.preservesPitch).toBe(true);
    let ended = false;
    void playing.ended.then(() => { ended = true; });
    a.fire('ended');
    await Promise.resolve();
    expect(ended).toBe(true);
  });
  it('a file that never answers resolves undefined after 4 s, and never plays later', async () => {
    vi.useFakeTimers();
    try {
      const a = fakeAudio({ duration: 3 });
      const p = voice('voices/X.mp3', () => true, () => a.element);
      await vi.advanceTimersByTimeAsync(4000);
      expect(await p).toBeUndefined();
      a.fire('loadedmetadata');
      await vi.advanceTimersByTimeAsync(0);
      expect(a.plays()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
  it('a voice that has ended never plays again on resume', async () => {
    const a = fakeAudio({ duration: 2 });
    const p = voice('voices/X.mp3', () => true, () => a.element);
    a.fire('loadedmetadata');
    const playing = (await p)!;
    a.fire('ended');
    playing.pause();
    playing.resume();
    expect(a.plays()).toBe(1);
  });
});

describe('sound files', () => {
  it('soundFiles names every sound the content plays', () => {
    expect([...soundFiles(pub)].sort()).toEqual(['EV1-1', 'EV1-2', 'EV1-3', 'EV2-1', 'EV2-3', 'EV2-4', 'EV2-creak'].map((n) => `sounds/${n}.mp3`));
    for (const f of JSON.stringify(pub).match(/sounds\/[\w-]+\.mp3/g) ?? []) expect(soundFiles(pub), f).toContain(f); // a sound the content names in a new field
  });
  it('every sound file exists as a short MP3, under 2 MB in all', () => {
    let total = 0;
    for (const f of soundFiles(pub)) {
      const path = `assets/${f}`;
      expect(existsSync(path), path).toBe(true);
      const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', path], { encoding: 'utf8' }));
      expect(probe.streams[0].codec_name, path).toBe('mp3');
      expect(Number(probe.format.duration), path).toBeLessThan(6);
      total += statSync(path).size;
    }
    expect(total).toBeLessThan(2_000_000);
  });
  it('every sound file has a source and a licence in CREDITS.md', () => {
    const lines = readFileSync('assets/sounds/CREDITS.md', 'utf8').split('\n');
    for (const f of soundFiles(pub)) expect(lines.some((l) => l.includes(f.split('/').pop()!) && l.includes('CC0')), f).toBe(true);
  });
});

describe('hint voices', () => {
  it('every hint level plays a voice file that the voice tool renders, with the hint\'s own words', () => {
    const lines = voiced(pub);
    const files = pub.hints.flatMap((h) => (['soft', 'firm'] as const).map((level) => {
      const file = hintVoice(h.id, level);
      const v = lines.find((x) => `voices/${x.id}.mp3` === file);
      expect(v, file).toBeDefined();
      expect([v!.speaker, v!.text], file).toEqual(['poirot', h[level]]);
      return file;
    }));
    expect(new Set(files).size).toBe(2 * pub.hints.length); // one file per hint level: 38 hints since stage 8
  });
});
