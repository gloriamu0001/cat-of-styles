import { describe, expect, it, vi } from 'vitest';

// Node has no Phaser; the rules under test need none of it.
vi.mock('phaser', () => ({ Scene: class {}, Scenes: { Events: {} }, Loader: { Events: {} }, GameObjects: { Events: {} } }));
vi.mock('../src/client/ui/CuePlayer.ts', () => ({ load: vi.fn() }));
vi.mock('../src/client/scenes/Panel.ts', () => ({ openPanel: vi.fn() }));
vi.mock('../src/client/scenes/Case.ts', () => ({ startReveal: vi.fn() }));
const { titleButtons } = await import('../src/client/scenes/Title.ts');
const { shown, speakerOf } = await import('../src/client/scenes/Opening.ts');
const { loadContent } = await import('../src/shared/validate.ts');

const { pub } = loadContent();

describe('title screen (step 5.8)', () => {
  it('no save: New game alone, primary', () => {
    expect(titleButtons(false, false)).toEqual([{ label: 'New game', kind: 'primary', action: 'new' }]);
  });
  it('a save: Continue primary, then New game secondary', () => {
    expect(titleButtons(true, false).map((b) => [b.label, b.kind])).toEqual([['Continue', 'primary'], ['New game', 'secondary']]);
  });
  it('a finished night: See the reveal primary (a reload must still reach it), then Play again', () => {
    expect(titleButtons(true, true).map((b) => [b.action, b.kind])).toEqual([['reveal', 'primary'], ['again', 'secondary']]);
  });
});

describe('opening subtitles', () => {
  it('the cat and a speaker are named, never with a portrait (the intro remake); a title has nobody', () => {
    expect(speakerOf(pub, { kind: 'cat', text: 'x' })).toEqual({ name: pub.intro.catName });
    expect(speakerOf(pub, { kind: 'speech', speaker: 'john', text: 'x' })).toEqual({ name: 'John' });
    expect(speakerOf(pub, { kind: 'title', text: 'x' })).toEqual({});
  });
  it('sounds and stage directions keep their brackets', () => {
    expect(shown({ kind: 'sound', text: '' }, 'A bell')).toBe('[A bell]');
    expect(shown({ kind: 'action', text: '' }, 'He bows')).toBe('He bows'); // no brackets (stage 8, decision 8)
    expect(shown({ kind: 'cat', text: '' }, 'Hello')).toBe('Hello');
  });
});
