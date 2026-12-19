// Stage 8, decision 11: the notice queue. One card at a time, the calling event first, then the act screen's, then rooms;
// each card stays 4 s or until a click on it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({}));
vi.mock('../src/client/scenes/Event.ts', () => ({ sound: vi.fn() }));
import { NOTICE_MS, noticeQueue, type Notice } from '../src/client/ui/Notice.ts';

const n = (text: string, priority: Notice['priority'] = 'room'): Notice => ({ text, icon: 'sound', priority });

describe('the notice queue', () => {
  let shown: string[], clicks: (() => void)[], fades: string[];
  const make = () => noticeQueue((x) => {
    shown.push(x.text);
    let click = () => {};
    const clicked = new Promise<void>((r) => { click = r; });
    clicks.push(click);
    return { clicked, fade: async () => { fades.push(x.text); } };
  });
  beforeEach(() => { vi.useFakeTimers(); shown = []; clicks = []; fades = []; });
  afterEach(() => vi.useRealTimers());

  it('shows one card at a time, each for 4 seconds', async () => {
    const q = make();
    q.push(n('a')); q.push(n('b'));
    expect(shown).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(NOTICE_MS - 1);
    expect(shown).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(1);
    expect(fades).toEqual(['a']);
    expect(shown).toEqual(['a', 'b']);
    await vi.advanceTimersByTimeAsync(NOTICE_MS);
    expect(fades).toEqual(['a', 'b']);
    expect(q.busy()).toBe(false);
  });

  it('a click on the card takes it away at once', async () => {
    const q = make();
    q.push(n('a')); q.push(n('b'));
    clicks[0]();
    await vi.advanceTimersByTimeAsync(0);
    expect(shown).toEqual(['a', 'b']);
  });

  it('the waiting cards play the calling event first, then the act screen, then rooms, each in order of arrival', async () => {
    const q = make();
    q.push(n('room on screen')); // shown at once, never cut short
    q.push(n('room 1')); q.push(n('act', 'act')); q.push(n('room 2')); q.push(n('call 1', 'call')); q.push(n('call 2', 'call'));
    expect(q.waiting()).toBe(5);
    await vi.advanceTimersByTimeAsync(6 * NOTICE_MS);
    expect(shown).toEqual(['room on screen', 'call 1', 'call 2', 'act', 'room 1', 'room 2']);
  });

  it('a card asked while the queue is idle shows at once', async () => {
    const q = make();
    q.push(n('a'));
    await vi.advanceTimersByTimeAsync(NOTICE_MS);
    q.push(n('b', 'call'));
    expect(shown).toEqual(['a', 'b']);
  });
});
