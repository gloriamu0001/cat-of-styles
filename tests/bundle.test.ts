import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadContent } from '../src/shared/validate.ts';
import { normalise, phraseLeaks, windowLeaks } from './spoilerScan.ts';

const { sec } = loadContent();
// Never fetched: XML namespace names, Phaser's console banner and game-config `url` text, and the case file page's
// plain link to this repository (a link a visitor may follow; nothing on the page loads it).
const NOT_FETCHED = ['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xhtml', 'https://phaser.io', 'https://phaser.io/',
  'https://github.com/gloriamu0001/cat-of-styles'];
/** The URLs in `text` that could reach the internet: anything but this machine and the NOT_FETCHED strings. */
const externalUrls = (text: string) => [...text.matchAll(/https?:\/\/[^\s"'`()<>\\]*/g)].map((m) => m[0])
  .filter((u) => !/^https?:\/\/(localhost|127\.0\.0\.1)(?=[:/]|$)/.test(u) && !NOT_FETCHED.includes(u));
let out: string;
let files: { file: string; text: string }[];

// Its own build in a temp folder, so it never races the start test over dist/; that also makes Vite's one-build-at-a-time lock safe to skip.
beforeAll(() => {
  execFileSync('node', ['tools/reveal.ts']);
  out = mkdtempSync(join(tmpdir(), 'cat-dist-'));
  execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error', '--bypass-lock']);
  files = readdirSync(out, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(js|html|css)$/.test(f))
    .map((file) => ({ file, text: readFileSync(join(out, file), 'utf8') }));
}, 120_000);
afterAll(() => rmSync(out, { recursive: true, force: true }));

describe('bundle', () => {
  it('no secret text in the built client', () => {
    const js = files.filter((f) => f.file.endsWith('.js'));
    expect(js.length).toBeGreaterThan(0);
    const text = normalise(js.map((f) => f.text));
    expect(windowLeaks(text, sec)).toEqual([]);
    // Known false match: the spoiler "correct" in Phaser's `_timeCorrection`; everything else is a substring match.
    expect(phraseLeaks(text.replaceAll('_timecorrection', ''), sec)).toEqual([]);
  }, 60_000); // the scan takes about 8 s when the whole suite runs at once

  it('the reveal file is built but not linked', () => {
    expect(existsSync(join(out, 'reveal/reveal.json'))).toBe(true);
    const count = (ext: string) => files.filter((f) => f.file.endsWith(ext)).filter((f) => f.text.includes('reveal/reveal.json')).length;
    // The Reveal scene's loadReveal fetches it: the bundle names the path once.
    expect(count('.js')).toBe(1);
    expect(count('.html')).toBe(0);
  });

  it('no .js file holds a key of the secret reveal translations', () => {
    // content/secret/i18n/*.json (lane G) reach the player only as assets/reveal/i18n/<lang>.json, fetched on demand.
    const dir = 'content/secret/i18n';
    const keys = existsSync(dir) ? readdirSync(dir).flatMap((f) => Object.keys(JSON.parse(readFileSync(join(dir, f), 'utf8')))) : [];
    const js = files.filter((f) => f.file.endsWith('.js'));
    expect(keys.filter((k) => js.some((f) => f.text.includes(k)))).toEqual([]);
  });

  it('no external URLs in dist', () => {
    expect(files.filter((f) => f.file.endsWith('.html')).length).toBeGreaterThan(0);
    expect(files.flatMap((f) => externalUrls(f.text).map((u) => `${f.file}: ${u}`))).toEqual([]);
  });

  it('the URL filter lets through only this machine and the known Phaser strings', () => {
    expect(externalUrls('"http://localhost:5173/x" "http://127.0.0.1/y" "https://phaser.io"')).toEqual([]);
    expect(externalUrls('"http://localhost.evil.com/x" "https://phaser.io.cdn.example/phaser.js" <link href="https://fonts.googleapis.com/css2">'))
      .toEqual(['http://localhost.evil.com/x', 'https://phaser.io.cdn.example/phaser.js', 'https://fonts.googleapis.com/css2']);
  });
});
