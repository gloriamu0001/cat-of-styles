/// <reference types="vite/client" />
import { hasAsset } from '../shared/text.ts';

// The build knows which pictures and sounds exist; a missing picture draws a placeholder, a missing sound plays as text.
const MANIFEST = new Set(Object.keys(import.meta.glob(['/assets/**', '!/assets/reveal/**'], { query: '?url' })).map((k) => k.slice('/assets/'.length)));
// A PNG counts as there when its WebP is: the public repository ships the WebP pictures only (tools/webp.ts, WEBP_ONLY).
export const has = (file: string) => hasAsset(MANIFEST, file) || (/\.png$/.test(file) && MANIFEST.has(file.replace(/\.png$/, '.webp')));

/** `file` with .png swapped for .webp when the build made a WebP beside it. */
export const served = (manifest: Set<string>, file: string): string => {
  const webp = file.replace(/\.png$/, '.webp');
  return webp !== file && manifest.has(webp) ? webp : file;
};

/** Where a file under assets/ lives; the site may sit under /<repo>/ (GitHub Pages). Dev serves the PNG when there is one, so a fresh picture never hides behind an old WebP. */
export const url = (file: string): string => import.meta.env.BASE_URL + (import.meta.env.DEV && MANIFEST.has(file) ? file : served(MANIFEST, file));
