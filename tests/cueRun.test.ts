import { describe, expect, it } from 'vitest';
import type { Playing } from '../src/client/audio.ts';
import { lastCatCue, lastCatSpeech, runCues, type Stage } from '../src/client/cueRun.ts';

/** A stage that records its calls; sleep and waitGo resolve at once. With voiceSeconds, every voice request gets a voice that long. */
function fake(opts: { voiceSeconds?: number } = {}) {
  const log: string[] = [];
  let shows = 0;
  let closeAt = Infinity;
  const playing = (seconds: number): Playing => ({
    seconds,
    get ended() { log.push('voice-ended'); return Promise.resolve(); },
    pause() {},
    resume() {},
    stop() { log.push('voice-stopped'); },
  });
  const stage: Stage = {
    show: (_cue, piece) => { shows++; log.push(`show:${piece}`); },
    voice: async () => (opts.voiceSeconds === undefined ? undefined : playing(opts.voiceSeconds)),
    sleep: async (s) => { log.push(`sleep:${Math.round(s * 1000) / 1000}`); },
    waitGo: async () => { log.push('go'); },
    closed: () => shows >= closeAt,
  };
  return { stage, log, closeAfter: (n: number) => { closeAt = n; } };
}

describe('runCues', () => {
  it('a speech cue without a voice file shows each piece for its share of the hold time, at READ_PACE (review fix S10)', async () => {
    const f = fake();
    expect(await runCues([{ kind: 'speech', id: 'X1', speaker: 'john', text: 'a b c d e f g h i j k l m n o' }], f.stage)).toBe('done');
    // captionPieces cuts a long sentence with no comma near an even split; a tie gives the longer first piece: 8 and 7 words.
    expect(f.log).toEqual(['show:a b c d e f g h', 'sleep:4', 'show:i j k l m n o', 'sleep:3.5']);
  });
  it('a voiced cue shares the voice length, waits for the voice to end, then 500 ms more (S10)', async () => {
    const f = fake({ voiceSeconds: 10 });
    await runCues([{ kind: 'speech', id: 'X1', speaker: 'john', text: 'a b c d e f g h i j k l m n o' }], f.stage);
    expect(f.log).toEqual(['show:a b c d e f g h', 'sleep:5.333', 'show:i j k l m n o', 'sleep:4.667', 'voice-ended', 'sleep:0.5']);
  });
  it('a cue marked wait stays until Enter', async () => {
    const f = fake();
    await runCues([{ kind: 'cat', text: 'My drawer.', wait: true }], f.stage);
    expect(f.log).toEqual(['show:My drawer.', 'go']);
  });
  it('stops when the stage closes, and stops the voice', async () => {
    const f = fake({ voiceSeconds: 10 });
    f.closeAfter(1); // closed() is true after the first show
    expect(await runCues([{ kind: 'speech', id: 'X1', speaker: 'john', text: 'One.' }, { kind: 'cat', text: 'Two.' }], f.stage)).toBe('closed');
    expect(f.log).toEqual(['show:One.', 'sleep:10', 'voice-stopped']);
  });
  it('a stage-direction cue shows for its length and asks for no voice', async () => {
    const f = fake({ voiceSeconds: 10 });
    await runCues([{ kind: 'action', text: 'He bows.' }], f.stage);
    expect(f.log).toEqual(['show:He bows.', 'sleep:2.5']);
  });
  it('a stage direction of up to 16 words shows as one piece, 17 words as two; other kinds cut at 12', async () => {
    const text = 'He sets the ornaments and spill vases on the mantelpiece in one perfect row.'; // 14 words
    const action = fake();
    await runCues([{ kind: 'action', text }], action.stage);
    expect(action.log.filter((e) => e.startsWith('show:'))).toEqual([`show:${text}`]);
    const long = fake();
    await runCues([{ kind: 'action', text: 'a b c d e f g h i j k l m n o p q' }], long.stage); // 17 words
    expect(long.log.filter((e) => e.startsWith('show:'))).toHaveLength(2);
    const cat = fake();
    await runCues([{ kind: 'cat', text }], cat.stage);
    expect(cat.log.filter((e) => e.startsWith('show:'))).toHaveLength(2);
  });
  it('cat cues are voiced too; titles are not', async () => {
    const f = fake();
    const asked: string[] = [];
    f.stage.voice = async (c) => { asked.push(c.kind); return undefined; };
    await runCues([{ kind: 'cat', text: 'One.' }, { kind: 'title', text: 'Two.' }, { kind: 'speech', id: 'X', speaker: 'john', text: 'Three.' }], f.stage);
    expect(asked).toEqual(['cat', 'speech']);
  });
  it('a voiced cat cue shares the voice length and waits for it', async () => {
    const f = fake({ voiceSeconds: 10 });
    await runCues([{ kind: 'cat', text: 'My drawer.' }], f.stage);
    expect(f.log).toEqual(['show:My drawer.', 'sleep:10', 'voice-ended', 'sleep:0.5']);
  });
  it('captions are translated whole, then cut; the voice gets the English cue', async () => {
    const f = fake();
    const heard: string[] = [];
    f.stage.voice = async (c) => { heard.push(c.text); return undefined; };
    await runCues([{ kind: 'cat', text: 'My drawer.' }], f.stage, (s) => (s === 'My drawer.' ? 'Mijn la.' : s));
    expect(f.log).toEqual(['show:Mijn la.', 'sleep:2.5']);
    expect(heard).toEqual(['My drawer.']);
  });
  it('remembers the last cat cue shown', async () => {
    await runCues([{ kind: 'cat', text: 'First.' }, { kind: 'speech', id: 'X', speaker: 'john', text: 'Hm.' }, { kind: 'cat', text: 'Last.' }, { kind: 'title', text: 'End' }], fake().stage);
    expect(lastCatCue()?.text).toBe('Last.');
    // A click on the cat says the whole speech again from its first line (stage 5b, rule 12).
    expect(lastCatSpeech().map((c) => c.text)).toEqual(['First.', 'Last.']);
    await runCues([{ kind: 'speech', id: 'X', speaker: 'john', text: 'No cat here.' }], fake().stage);
    expect(lastCatSpeech().map((c) => c.text)).toEqual(['First.', 'Last.']); // a list without the cat keeps it
  });
  it('a Chinese caption has no spaces: it is cut after its punctuation, at most 32 characters a piece', async () => {
    const [a, b, c] = ['这是我的抽屉，我每天都睡在里面。', '可是今天早上，抽屉被人打开了，里面的东西也不见了。', '谁干的？'];
    const f = fake();
    await runCues([{ kind: 'cat', text: 'My drawer.' }], f.stage, () => a + b + c);
    expect(f.log.filter((e) => e.startsWith('show:'))).toEqual([`show:${a}`, `show:${b}${c}`]);
    const long = fake();
    await runCues([{ kind: 'cat', text: 'x' }], long.stage, () => '字'.repeat(70));
    expect(long.log.filter((e) => e.startsWith('show:')).map((e) => [...e].length - 5)).toEqual([32, 32, 6]);
  });
});
