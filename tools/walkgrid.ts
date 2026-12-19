// Fills the `rows` of a walk grid from its traced floor and obstacles: node tools/walkgrid.ts A02 [A03 ...]
// Run it after every change to `floor` or `obstacles`; tests/walkgrid.test.ts fails on stale rows.
import { readFileSync, writeFileSync } from 'node:fs';
import { makeRows, type WalkGrid } from '../src/shared/walkgrid.ts';

for (const room of process.argv.slice(2)) {
  const file = `content/public/walkgrid/${room}.json`;
  const g: WalkGrid = JSON.parse(readFileSync(file, 'utf8'));
  g.rows = makeRows(g);
  // One row per line keeps the file readable and its diffs small.
  const { rows, ...rest } = g;
  const head = JSON.stringify(rest, null, 2).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]').replace(/\n}$/, '');
  writeFileSync(file, `${head},\n  "rows": [\n${rows.map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]\n}\n`);
  console.log(`${file}: ${rows.length} rows, ${rows.reduce((n, r) => n + [...r.cells].filter((c) => c === '.').length, 0)} walkable cells`);
}
