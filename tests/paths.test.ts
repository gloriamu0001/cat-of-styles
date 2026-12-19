import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : n.endsWith('.ts') ? [join(d, n)] : []));

describe('asset paths', () => {
  it('no loader uses an absolute path', () => {
    // Pages serves under /<repo>/, so '/' + file breaks; use url() from assets.ts.
    const bad = walk('src/client').filter((f) => /'\/'\s*\+/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});
