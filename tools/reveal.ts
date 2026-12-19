import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { revealScript, verdictId } from '../src/shared/reveal.ts';
import { loadContent } from '../src/shared/validate.ts';

// Builds assets/reveal/: the reveal script and the media it names, copied from content/secret/media (Task 0.3, spec 7.6).
const { pub, sec } = loadContent();
const script = revealScript(pub, sec.endings, sec.solution);
const cues = [...script.fallback, ...script.blocks.flatMap((b) => b.cues), ...Object.values(script.verdict?.right ?? {})];
const wanted = new Set([...cues.flatMap((c) => [c.image, c.clip, c.kind === 'speech' && c.id ? `reveal/${c.id}.mp3` : undefined]
  .filter((f): f is string => !!f?.startsWith('reveal/'))),
  // Poirot's Verdict lines (Case.ts plays them before the reveal)
  ...Object.entries(script.verdict?.lines ?? {}).flatMap(([p, g]) => Object.keys(g).map((k) => `reveal/${verdictId(p, k)}.mp3`))]);
rmSync('assets/reveal', { recursive: true, force: true });
mkdirSync('assets/reveal', { recursive: true });
script.files = [...wanted].filter((f) => {
  const name = f.slice('reveal/'.length);
  if (existsSync(`content/secret/media/${name}`)) { copyFileSync(`content/secret/media/${name}`, `assets/reveal/${name}`); return true; }
  console.warn(`reveal: ${name} is missing, skipped`);
  return false;
});
// Secret translations (lane G) ride along as assets/reveal/i18n/<lang>.json when they exist.
if (existsSync('content/secret/i18n')) {
  mkdirSync('assets/reveal/i18n', { recursive: true });
  for (const f of readdirSync('content/secret/i18n').filter((n) => n.endsWith('.json'))) copyFileSync(`content/secret/i18n/${f}`, `assets/reveal/i18n/${f}`);
}
writeFileSync('assets/reveal/reveal.json', JSON.stringify(script));
console.log(`reveal: ${script.files.length} files`);
