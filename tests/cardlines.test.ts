// Step 2.4: lines go on by themselves (500 ms after the voice since review fix S10), "Wait for me" waits on every page; the fact chips.
import { describe, expect, it } from 'vitest';
import type { Playing } from '../src/client/audio.ts';
import { runCues, type Stage } from '../src/client/cueRun.ts';
import { loadContent } from '../src/shared/validate.ts';

function fake(voiceSeconds?: number) {
  const log: string[] = [];
  const playing = (seconds: number): Playing => ({ seconds, ended: Promise.resolve(), pause() {}, resume() {}, stop() {} });
  const stage: Stage = {
    show: (_c, piece, page, pages) => { log.push(`show:${piece}:${page! + 1}/${pages}`); },
    voice: async () => (voiceSeconds === undefined ? undefined : playing(voiceSeconds)),
    sleep: async (s) => { log.push(`sleep:${Math.round(s * 1000) / 1000}`); },
    waitGo: async () => { log.push('go'); },
    closed: () => false,
  };
  return { stage, log };
}
const LONG = 'a b c d e f g h i j k l m n o'; // two pages of 8 and 7 words

describe('lines go on by themselves', () => {
  it('a line without a voice turns its pages after a reading time, with no extra pause', async () => {
    const f = fake();
    await runCues([{ kind: 'speech', id: 'X', speaker: 'john', text: LONG }], f.stage);
    expect(f.log).toEqual(['show:a b c d e f g h:1/2', 'sleep:4', 'show:i j k l m n o:2/2', 'sleep:3.5']);
  });
  it('a voiced line turns 500 ms after its voice ends (review fix S10)', async () => {
    const f = fake(4);
    await runCues([{ kind: 'cat', text: 'My drawer.' }, { kind: 'cat', text: 'Wool.' }], f.stage);
    expect(f.log).toEqual(['show:My drawer.:1/1', 'sleep:4', 'sleep:0.5', 'show:Wool.:1/1', 'sleep:4', 'sleep:0.5']);
  });
  it('"Wait for me" waits for a click or Enter on every page, voiced or not', async () => {
    for (const v of [undefined, 4]) {
      const f = fake(v);
      await runCues([{ kind: 'speech', id: 'X', speaker: 'john', text: LONG }, { kind: 'cat', text: 'Wool.' }], f.stage, undefined, { waitForMe: true });
      expect(f.log).toEqual(['show:a b c d e f g h:1/2', 'go', 'show:i j k l m n o:2/2', 'go', 'show:Wool.:1/1', 'go']);
    }
  });
  it('a cue marked wait still waits without "Wait for me", and adds no pause', async () => {
    const f = fake(4);
    await runCues([{ kind: 'cat', text: 'My drawer.', wait: true }], f.stage);
    expect(f.log).toEqual(['show:My drawer.:1/1', 'go']);
  });
});

describe('fact chips', () => {
  const { pub } = loadContent();
  it('every core item has one to three short chips; other items none yet', () => {
    for (const e of pub.evidence) {
      if (e.tier !== 'core') { expect(e.facts, e.id).toBeUndefined(); continue; }
      expect(e.facts?.length, e.id).toBeGreaterThanOrEqual(1);
      expect(e.facts!.length, e.id).toBeLessThanOrEqual(3);
      for (const f of e.facts!) expect(f.length, `${e.id} ${f}`).toBeLessThanOrEqual(28); // one chip fits the 620 px column
    }
  });
  it("each chip's numbers come from the item's own text", () => {
    const words: Record<string, string> = { one: '1', two: '2', six: '6', seventy: '70' };
    for (const e of pub.evidence.filter((x) => x.facts)) {
      const text = e.states.map((s) => s.text).join(' ').replace(/seventy thousand/g, '70000').replace(/\b(one|two|six|seventy)\b/gi, (w) => words[w.toLowerCase()]).replace(/(\d),(\d)/g, '$1$2');
      for (const n of e.facts!.join(' ').replace(/(\d),(\d)/g, '$1$2').match(/\d+/g) ?? []) expect(text, `${e.id} ${n}`).toMatch(new RegExp(`\\b${n}`));
    }
  });
});
