import { describe, expect, it } from 'vitest';
import { nextFocus } from '../src/client/ui/focus.ts';

describe('keyboard focus', () => {
  it('Tab goes forward and wraps; Shift+Tab goes back and wraps; the first press picks an end', () => {
    expect(nextFocus(-1, 3, false)).toBe(0);
    expect(nextFocus(-1, 3, true)).toBe(2);
    expect(nextFocus(0, 3, false)).toBe(1);
    expect(nextFocus(2, 3, false)).toBe(0);
    expect(nextFocus(0, 3, true)).toBe(2);
    expect(nextFocus(1, 3, true)).toBe(0);
    expect(nextFocus(0, 1, false)).toBe(0);
  });
});
