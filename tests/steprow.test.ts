// Step 5.5: the cat's bubble lists the steps of one click (Jump up, Sniff, Look), the current one in ivory.
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ Scene: class {} })); // Room.ts, reached through the cat, extends Phaser.Scene
import { stepLabels, stepStates } from '../src/client/room/steps.ts';

describe("the cat's step row", () => {
  it('names the approach, then each use, and says a jump once', () => {
    const jump = { kind: 'jump', jump: { from: { x: 0, y: 0 }, to: { x: 0, y: 0 }, facing: 1 } } as const;
    expect(stepLabels([{ kind: 'walk', path: [] }, jump], ['jump', 'sniff', 'inspect'])).toEqual(['Jump up', 'Sniff', 'Look']);
    expect(stepLabels([], ['inspect'])).toEqual(['Look']);
    expect(stepLabels([{ kind: 'walk', path: [] }], [])).toEqual([]);
  });

  it('marks the steps before the current one done and the rest next', () => {
    expect(stepStates(3, 1)).toEqual(['done', 'now', 'next']);
    expect(stepStates(2, -1)).toEqual(['next', 'next']);
  });
});
