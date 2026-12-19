// The New find page's short line (stage 5c, F5): one sentence or clause from the card text, key words marked red.
import { describe, expect, it } from 'vitest';
import { shortLine } from '../src/client/room/findLine.ts';

describe('New find short line', () => {
  it('takes the first sentence with a key word', () => {
    expect(shortLine('Behind the jug. Extra large bottle: **12 doses**. **Supplied 5th July**.')).toEqual([{ s: 'Extra large bottle: ', key: false }, { s: '12 doses', key: true }, { s: '.', key: false }]);
  });
  it('cuts a long sentence to its clause with the key word', () => {
    const long = 'On the chest of drawers: a spirit lamp, a small saucepan with a skin of cold cocoa, and **an empty, used cup**. You sniff.';
    expect(shortLine(long)).toEqual([{ s: 'And ', key: false }, { s: 'an empty, used cup', key: true }, { s: '.', key: false }]);
  });
  it('without key words, the first sentence, cut at a word', () => {
    expect(shortLine('You smell coffee where no coffee should be. It comes from the vase.')).toEqual([{ s: 'You smell coffee where no coffee should be.', key: false }]);
    expect(shortLine(`${'word '.repeat(30)}end.`)[0].s.endsWith('…')).toBe(true);
  });
});
