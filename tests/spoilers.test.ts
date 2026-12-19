import { describe, expect, it } from 'vitest';
import { loadContent } from '../src/shared/validate.ts';
import { normalise, phraseLeaks, strings, windowLeaks } from './spoilerScan.ts';

const { pub, sec } = loadContent();

const publicText = normalise(strings(pub));

describe('spoilers', () => {
  it('no hidden meaning appears in public content', () => {
    const leaks = windowLeaks(publicText, sec);
    expect(leaks).toEqual([]);
  });

  it('no spoiler phrase appears in public content', () => {
    expect(sec.spoilers.length).toBeGreaterThan(5);
    expect(phraseLeaks(publicText, sec)).toEqual([]);
  });
});
