// Stage 8: a version 1 save gains Poirot's place (review finding 2); an old unread list goes into the notebook ("the cat reads").
import { describe, expect, it } from 'vitest';
import { migrate } from '../src/client/api.ts';
import { newGame } from '../src/shared/engine.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();
const old = (over: object) => { const { poirot, unread, ...s } = { ...newGame(pub, 0), ...over } as any; return { ...s, version: 1 }; };

describe('migrate', () => {
  it('keeps Poirot beside the cat where he may stand', () => {
    expect(migrate(old({ area: 'A01' }))).toMatchObject({ version: 2, poirot: 'A01' });
    expect(migrate(old({ area: 'A01' }))).not.toHaveProperty('unread');
  });
  it('moves the unread documents of an old save into the notebook as found, version 1 or 2', () => {
    const v2 = { ...newGame(pub, 0), notebook: ['JC1', 'E36'], unread: ['E14', 'E36'] };
    const r = migrate(v2);
    expect(r.notebook).toEqual(['JC1', 'E36', 'E14']);
    expect(r).not.toHaveProperty('unread');
    expect(migrate({ ...old({ area: 'A01', notebook: ['JC1'] }), unread: ['E14'] }).notebook).toEqual(['JC1', 'E14']);
  });
  it('sends him to the hall where he may not stand yet (A02 before John hands over his keys)', () => {
    expect(migrate(old({ area: 'A02' })).poirot).toBe('A01');
  });
});
