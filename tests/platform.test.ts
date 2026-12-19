import { readFileSync } from 'node:fs';
import nl from '../content/i18n/nl.json';
import zh from '../content/i18n/zh.json';
import { beforeEach, describe, expect, it, vi } from 'vitest';

class FakeAudio {
  static made: FakeAudio[] = [];
  static refuse = false;
  plays = 0;
  src: string;
  constructor(src = '') { this.src = src; FakeAudio.made.push(this); }
  play() { this.plays++; return FakeAudio.refuse ? Promise.reject(new Error('NotAllowed')) : Promise.resolve(); }
  paused = 0;
  pause() { this.paused++; }
  volume = 1;
  addEventListener() {}
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

let platform: typeof import('../src/client/platform.ts');
beforeEach(async () => {
  FakeAudio.made = [];
  FakeAudio.refuse = false;
  vi.stubGlobal('Audio', FakeAudio);
  vi.resetModules();
  platform = await import('../src/client/platform.ts');
});

describe('platform', () => {
  it('unlock plays every pooled element before its first await', async () => {
    const p = platform.unlockAudio();
    expect(FakeAudio.made.length).toBe(platform.POOL_SIZE);
    expect(FakeAudio.made.every((a) => a.plays === 1)).toBe(true);
    await p;
  });

  it('a refused unlock is not an error', async () => {
    FakeAudio.refuse = true;
    await expect(platform.unlockAudio()).resolves.toBeUndefined();
  });

  it('a second unlock makes no new elements', async () => {
    await platform.unlockAudio();
    await platform.unlockAudio();
    expect(FakeAudio.made.length).toBe(platform.POOL_SIZE);
  });

  it('after unlock, pooledAudio reuses the pool in turn', async () => {
    await platform.unlockAudio();
    const got = Array.from({ length: platform.POOL_SIZE + 1 }, (_, i) => platform.pooledAudio(`voices/${i}.mp3`));
    expect(new Set(got).size).toBe(platform.POOL_SIZE);
    expect(got[platform.POOL_SIZE]).toBe(got[0]);
    expect(got[0].src).toBe(`voices/${platform.POOL_SIZE}.mp3`);
    expect(FakeAudio.made.length).toBe(platform.POOL_SIZE);
  });

  it('a voice that takes a pooled element before the unlock settles is not paused', async () => {
    const p = platform.unlockAudio();
    const voice = FakeAudio.made[0];
    voice.src = 'voices/x.mp3'; // what pooledAudio does once the pool exists
    await p;
    expect(voice.paused).toBe(0);
    expect(FakeAudio.made[1].paused).toBe(1);
  });

  it('before unlock, pooledAudio makes a fresh element', () => {
    expect(platform.pooledAudio('a.mp3').src).toBe('a.mp3');
    expect(FakeAudio.made.length).toBe(1);
  });

  it('the iPhone tip shows in an iPhone browser tab only', () => {
    expect(platform.iphoneTip(IPHONE, false)).toBe('For full screen: Share, then Add to Home Screen.');
    expect(platform.iphoneTip(IPHONE, true)).toBeUndefined();
    expect(platform.iphoneTip(ANDROID, false)).toBeUndefined();
    expect(platform.iphoneTip(MAC_SAFARI, false)).toBeUndefined();
  });

  it('index.html: viewport, open to search engines, manifest, home-screen tags and the turn screen', () => {
    const html = readFileSync('index.html', 'utf8');
    for (const s of ['viewport-fit=cover', '<meta name="description" content="', '<link rel="manifest" href="/manifest.webmanifest">',
      'apple-mobile-web-app-capable', 'touch-action: none', '<div id="turn">', 'Turn your screen sideways',
      '@media (orientation: portrait) and (hover: none)', 'mountTurnScreen()']) expect(html, s).toContain(s);
  });

  it('index.html: the loading screen shows the title in the saved language, in the game colours (realignment 1)', () => {
    const html = readFileSync('index.html', 'utf8');
    for (const s of ['<div id="loading">', '#1F3B2D', '#B8924A', '#F1E8D4', 'role="progressbar"', "localStorage.getItem('cat-of-styles:lang')",
      `nl: '${nl['The Cat of Styles']}'`, `zh: '${zh['The Cat of Styles']}'`, '>The Cat of Styles</h1>']) expect(html, s).toContain(s);
    expect(readFileSync('src/client/main.ts', 'utf8')).toContain("getElementById('loading')?.remove()");
  });

  it('the go-on prompt names the platform: Tap on touch, Enter or click on desktop (playtest fix 6)', () => {
    for (const [touch, words] of [[true, 'Tap to go on'], [false, 'Enter or click to go on']] as const) {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(hover: none)' && touch }));
      expect(platform.goOnWords()).toBe(words);
    }
  });

  it('on touch, a how-to line says Tap in its caption; elsewhere, and for other lines, the caption is the translation (playtest fix 10)', () => {
    const click = 'Click a person, then a topic. Poirot asks; I supply the charm.';
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(hover: none)' }));
    expect(platform.caption(click)).toBe('Tap a person, then a topic. Poirot asks; I supply the charm.');
    expect(platform.caption("Click the drawer. I don't take orders; I simply agree.")).toBe("Tap the drawer. I don't take orders; I simply agree.");
    expect(platform.caption('My drawer.')).toBe('My drawer.');
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    expect(platform.caption(click)).toBe(click);
  });
});

it('the public site is open to search engines: no noindex, and robots.txt allows all', () => {
  expect(readFileSync('index.html', 'utf8')).not.toContain('noindex');
  expect(readFileSync('assets/robots.txt', 'utf8')).toBe('User-agent: *\nAllow: /\n');
});
