import { describe, expect, it } from 'vitest';
import { frameOf, headingOf, type Sheet } from '../src/client/cat/sheet.ts';

const sheet = (loop: boolean): Sheet => ({ file: 'x.png', frames: 10, w: 1, h: 1, fps: 10, loop });

describe('drawn cat frames', () => {
  it('walks by steps, acts by progress, and loops or holds on the clock', () => {
    const k = { phase: 0, p: 0, t: 0 };
    expect(frameOf(sheet(true), 'steps', { ...k, phase: 2.35 })).toBe(3);
    expect(frameOf(sheet(true), 'progress', { ...k, p: 1 })).toBe(9);
    expect(frameOf(sheet(true), 'clock', { ...k, t: 1500 })).toBe(5);
    expect(frameOf(sheet(false), 'clock', { ...k, t: 1500 })).toBe(9);
    expect(frameOf(sheet(true), 'hold', { ...k, phase: 0.7 })).toBe(0);
  });
});

describe('walk sheet by direction', () => {
  it('walks toward the camera down the screen, away up it, and side on across it or on a diagonal', () => {
    expect(headingOf(0, 5)).toBe('toward');
    expect(headingOf(-2, 9)).toBe('toward'); // mostly down
    expect(headingOf(0, -5)).toBe('away');
    expect(headingOf(3, -10)).toBe('away'); // mostly up
    expect(headingOf(5, 0)).toBe('walk');
    expect(headingOf(-6, 1)).toBe('walk');
    expect(headingOf(4, 4)).toBe('walk'); // a diagonal keeps the side walk
    expect(headingOf(-4, -7)).toBe('walk'); // under twice as steep: still a diagonal
    expect(headingOf(4, 8)).toBe('toward'); // twice as steep: toward
  });
});
