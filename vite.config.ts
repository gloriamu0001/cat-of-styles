import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { pruneDist, toWebp } from './tools/webp.ts';

// Pictures go to WebP before the bundle (so the asset glob sees them); the PNG copies are dropped from the output.
const webp = (): Plugin => {
  let out = '';
  return {
    name: 'webp',
    apply: 'build',
    configResolved: (c) => { out = resolve(c.root, c.build.outDir); },
    buildStart: async () => { await toWebp(); },
    closeBundle: () => { pruneDist(out); },
  };
};

export default defineConfig({
  base: './',
  plugins: [webp()],
  publicDir: 'assets',
  // Dev mode serves the project folder; the secret case files and their media must never reach the browser.
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/content/secret/**', '**/docs/**', '**/tests/**', '**/tools/**'] },
    // Other agents' worktrees build HTML there, and an HTML change reloads every open game page to the title.
    // Absolute paths, so a dev server run inside a worktree (itself under .claude/) still watches its own files.
    watch: { ignored: [`${import.meta.dirname}/.claude/**`, `${import.meta.dirname}/.superpowers/**`] },
  },
  build: { rolldownOptions: { input: ['index.html'] } },
});
