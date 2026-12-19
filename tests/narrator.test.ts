import { describe, expect, it } from 'vitest';
import { narratorFile, sceneCues, spoken } from '../src/shared/cues.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();

describe('narrator voice files', () => {
  it('the same words give the same file', () => expect(narratorFile('And nobody has fed me.')).toBe(narratorFile('And nobody has fed me.')));
  it('different words give different files', () => {
    const cat = [
      ...Object.values(pub.cues).flat().filter((c) => c.kind === 'cat').map((c) => c.text),
      ...pub.scenes.flatMap((sc) => sceneCues(pub, sc.id)).filter((c) => c.kind === 'cat').map((c) => c.text),
      ...pub.evidence.flatMap((e) => e.states.flatMap((s) => s.subtitles ?? [])),
      ...pub.areas.flatMap((a) => (a.subtitle ? [a.subtitle] : [])),
    ];
    const words = new Set(cat.map(spoken));
    expect(words.size).toBeGreaterThan(50);
    expect(new Set([...words].map(narratorFile)).size).toBe(words.size);
  });
  it('the file name is voices/cat/<8 hex>.mp3', () => expect(narratorFile('x')).toMatch(/^voices\/cat\/[0-9a-f]{8}\.mp3$/));
});
