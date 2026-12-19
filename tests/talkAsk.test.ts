// D6 (2026-12-18): Poirot speaks each Talk question before the person answers.
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';

// Talk.ts reaches Phaser through Room.ts; Node has no Phaser, and the order under test needs none of it.
vi.mock('phaser', () => ({ Scene: class {}, Scenes: { Events: { SHUTDOWN: 'shutdown', RESUME: 'resume', PAUSE: 'pause' } }, Loader: { Events: { COMPLETE: 'complete' } } }));
vi.mock('../src/client/api.ts', () => ({ act: vi.fn(), getState: vi.fn() }));
const log: string[] = [];
vi.mock('../src/client/ui/CuePlayer.ts', () => ({
  GO_ON: ['keydown-SPACE', 'keydown-LEFT', 'keydown-RIGHT'],
  // Plays until skipped: a list that ends only when `until` settles, as a voiced question the player cuts short.
  playCues: vi.fn(async (_s: unknown, _p: unknown, cues: { text: string }[], opts: { until?: Promise<unknown> }) => {
    log.push(`play ${cues.map((c) => c.text).join(' / ')}`);
    await opts.until;
    log.push('skipped');
  }),
  load: vi.fn(),
}));

import { runCues, voicePath, type Stage } from '../src/client/cueRun.ts';
import { ask } from '../src/client/scenes/Talk.ts';
import { playCues } from '../src/client/ui/CuePlayer.ts';
import { questionCue } from '../src/shared/cues.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();
const fakeScene = () => {
  const input = Object.assign(new EventEmitter(), { keyboard: new EventEmitter() });
  return { scene: { input } as never, input };
};

describe("Poirot's question in Talk (D6)", () => {
  it('is the topic word for word, in his voice, as q-<line>; a keyword topic has none, unless the line has its own question', () => {
    expect(questionCue(pub, 'AL5')).toEqual({ kind: 'speech', speaker: 'poirot', id: 'q-AL5', text: 'Where were you on Monday evening?' });
    expect(questionCue(pub, 'DB7')?.text).toBe('What do you make of the tonic bottle?'); // the Show reaction to the tonic bottle
    expect([questionCue(pub, 'DB6'), questionCue(pub, 'PO2')]).toEqual([undefined, undefined]);
    expect([questionCue(pub, 'DB4')?.text, questionCue(pub, 'LC6')?.text]).toEqual(['Doctor, what do you make of this cocoa?', 'Lawrence, what do you make of this?']); // Gloria, 2026-12-18
  });

  it('plays before the answer: ask resolves only once the question is over', async () => {
    log.length = 0;
    const { scene, input } = fakeScene();
    const asked = ask(scene, pub, 'JC1').then(() => log.push('answer'));
    await new Promise((r) => setTimeout(r, 0));
    expect(log).toEqual(["play Who has the keys to Emily's rooms?"]); // the answer waits
    input.emit('pointerup');
    await asked;
    expect(log).toEqual(["play Who has the keys to Emily's rooms?", 'skipped', 'answer']);
    expect(vi.mocked(playCues).mock.calls.at(-1)![2]).toEqual([questionCue(pub, 'JC1')]);
  });

  it('a click or Space skips straight to the answer and leaves no listener behind', async () => {
    for (const key of ['pointerup', 'keydown-SPACE']) {
      const { scene, input } = fakeScene();
      const asked = ask(scene, pub, 'MC1');
      await new Promise((r) => setTimeout(r, 0));
      (key === 'pointerup' ? input : input.keyboard).emit(key);
      await asked;
      expect([input.listenerCount('pointerup'), input.keyboard.listenerCount('keydown-SPACE')], key).toEqual([0, 0]);
    }
  });

  it('a line with no question plays its answer at once', async () => {
    vi.mocked(playCues).mockClear();
    await ask(fakeScene().scene, pub, 'DB6');
    expect(playCues).not.toHaveBeenCalled();
  });

  it('without a recording, the words show for the reading pace; the recording is voices/q-<line>.mp3', async () => {
    const q = questionCue(pub, 'AL5')!;
    expect(voicePath(q)).toBe('voices/q-AL5.mp3');
    const steps: string[] = [];
    const stage: Stage = {
      show: (_c, piece) => { steps.push(`show:${piece}`); },
      voice: async () => undefined, // no file: CuePlayer's voice() answers undefined for a file the manifest lacks
      sleep: async (s) => { steps.push(`sleep:${s}`); },
      waitGo: async () => { steps.push('go'); },
      closed: () => false,
    };
    expect(await runCues([q], stage)).toBe('done');
    expect(steps).toEqual(['show:Where were you on Monday evening?', 'sleep:3']); // 6 words at 2.5 words a second, at READ_PACE 1.25 (review fix S10)
  });
});
