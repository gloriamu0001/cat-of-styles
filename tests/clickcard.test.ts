// Click to card (Gloria, 2026-12-17): the uses are posted when the cat arrives, the card opens at once, and neither the
// actions' animations nor the cat's line hold it.
import { describe, expect, it, vi } from 'vitest';

// Room.ts extends Phaser.Scene; Node has no Phaser, and the order under test needs none of it.
vi.mock('phaser', () => ({ Scene: class {}, Scenes: { Events: { SHUTDOWN: 'shutdown', RESUME: 'resume', PAUSE: 'pause' } }, Loader: { Events: { COMPLETE: 'complete' } } }));
const log: string[] = [];
vi.mock('../src/client/api.ts', () => ({ act: vi.fn(), getState: vi.fn() }));
vi.mock('../src/client/ui/Card.ts', () => ({ Card: class {}, evidenceCard: vi.fn(async () => { log.push('card'); }) }));
vi.mock('../src/client/ui/CuePlayer.ts', () => ({ playCues: vi.fn(async () => { log.push('cues'); }), load: vi.fn() }));

import { act } from '../src/client/api.ts';
import { Room } from '../src/client/scenes/Room.ts';
import { entry } from '../src/client/scenes/entry.ts';
import { evidenceCard } from '../src/client/ui/Card.ts';
import { playCues } from '../src/client/ui/CuePlayer.ts';
import { newGame } from '../src/shared/engine.ts';
import { loadContent } from '../src/shared/validate.ts';
import type { Use } from '../src/client/room/cat.ts';
import type { Hotspot } from '../src/client/rooms.ts';

const { pub } = loadContent();
const state = newGame(pub, 0);

describe('click to card', () => {
  it('posts every use, then starts the actions and opens the card without waiting for them', async () => {
    log.length = 0;
    vi.mocked(act).mockImplementation(async (u) => { log.push(`post ${(u as Use).ability}`); return { state, added: [], events: [] } as never; });
    let finish = () => {};
    const play = vi.fn(() => { log.push('play'); return new Promise<void>((r) => { finish = r; }); });
    const room = Object.assign(Object.create(Room.prototype), {
      busy: false, puppet: { facing: 1, container: { x: 0 }, play }, children: { list: [] }, // no door tags to unlock
      sys: { isActive: () => false, isPaused: () => false },
    }) as Room;
    const h = { item: 'E05', x: 100, y: 0, w: 10, h: 10 } as Hotspot;
    const uses = (['sniff', 'paw'] as const).map((ability): Use => ({ type: 'use', item: 'E05', ability }));
    await room.use(pub, h, uses, ['sniff', 'paw']); // returns although the first animation never ended
    expect(log).toEqual(['post sniff', 'post paw', 'play', 'card', 'cues']); // the cues: the cat's line over the card
    finish();
    await new Promise((r) => setTimeout(r, 0));
    expect(play).toHaveBeenCalledTimes(1); // the card closed: the next action does not start
  });

  it("opens the card, then plays the cat's first line over it as a subtitle until the card closes; a replay has none (D7)", async () => {
    log.length = 0;
    vi.mocked(evidenceCard).mockClear();
    vi.mocked(playCues).mockClear();
    const out = { state, added: ['E05'], events: [] };
    await entry({} as never, pub, out as never, 'E05');
    expect(log).toEqual(['card', 'cues']); // no cue list before the card
    expect(vi.mocked(evidenceCard).mock.calls[0][4]).toEqual({ subtitle: true });
    const [, , cues, opts] = vi.mocked(playCues).mock.calls[0];
    expect(cues).toHaveLength(1);
    expect(cues[0]).toMatchObject({ kind: 'cat' });
    expect(opts).toMatchObject({ covered: true, until: vi.mocked(evidenceCard).mock.results[0].value });
    log.length = 0;
    await entry({} as never, pub, out as never, 'E05', { replay: true });
    expect(log).toEqual(['card']);
    expect(vi.mocked(evidenceCard).mock.calls[1][4]).toEqual({ subtitle: false });
  });
});
