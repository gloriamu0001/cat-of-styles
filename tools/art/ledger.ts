// The art spend ledger: one row per Nano Banana call, so a rerun cannot spend past a batch's approved budget.
export const LEDGER = 'docs/art/image-spend-log.md';
export const LEDGER_HEAD = '# Nano Banana log\n\n| time | batch | model | size | id | result | est. USD |\n|---|---|---|---|---|---|---|\n';

/** A message starting with "Budget stop:" when the next call of `batch` at `price` must not run. */
export function budgetStop(log: string, batch: string, price: number, budget: number): string | undefined {
  const rows = log.split('\n').filter((l) => /^\| \d{4}-/.test(l)).map((l) => l.split('|').map((c) => c.trim()))
    .filter((c) => c[2] === batch);
  const errors = rows.filter((c) => c[6].startsWith('ERROR')).length;
  const spent = rows.reduce((s, c) => s + (Number(c[7]) || 0), 0);
  if (errors >= 5) return `Budget stop: ${errors} errors in batch ${batch}.`;
  if (spent + price > budget + 1e-9) return `Budget stop: batch ${batch} spent $${spent.toFixed(4)} of $${budget}; the next call costs $${price}.`;
  return undefined;
}
