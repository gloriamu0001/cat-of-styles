import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MIN, minFor, PHONE_MIN, TEXT, UI } from '../src/client/ui/styles.ts';

/** The pixel value of a size expression such as `TEXT.title * 1.5` or `` `${UI.text}px` ``, on a desktop; undefined when it holds anything else. */
const size = (expr: string): number | undefined => {
  const pick = expr.match(/^\S+\s*\?\s*(.+?)\s*:\s*(.+)$/); // `phone ? px(14) : px(17)`: the smaller of the two
  if (pick) { const a = size(pick[1]), b = size(pick[2]); return a === undefined || b === undefined ? undefined : Math.min(a, b); }
  // phoneHeight (ui/Window.ts): CSS px on a phone, in page px
  const flat = expr.replace(/\bpx\(([\d.]+)\)/g, (_, n: string) => String(Math.ceil((Number(n) * 4) / 3 - 1e-9)))
    .replace(/\bphoneHeight\(([\d.]+)\)/g, (_, n: string) => String(Math.round((Number(n) * 1080) / 390)))
    .replace(/\b(TEXT|MIN|UI)\.(\w+)/g, (_, o: string, k: string) => String((o === 'TEXT' ? TEXT : MIN)[k as never] ?? 'x'))
    .replace(/['"`]|\$\{|\}|px/g, '');
  if (!/^[\d\s.+\-*/()]+$/.test(flat)) return undefined;
  try { return Function(`return (${flat})`)() as number; } catch { return undefined; }
};

/** Each `fontSize:` value that is not a label (UI.label) and not at least MIN.text. An unknown value counts. */
const fontOffenders = (file: string, src: string): string[] => {
  const out: string[] = [];
  for (const m of src.matchAll(/fontSize:\s*((?:\$\{[^}]*\}|[^,}\n])+)/g)) {
    const expr = m[1].trim();
    const px = size(expr);
    if (expr !== 'MIN.label' && expr !== 'UI.label' && !(px !== undefined && px >= MIN.text)) out.push(`${file}: fontSize ${expr}`);
  }
  return out;
};

/** The arguments of the call whose "(" is at `open`, split at top-level commas. */
const args = (src: string, open: number): string[] => {
  const out: string[] = [];
  let depth = 0, from = open + 1;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') { if (--depth === 0) { out.push(src.slice(from, i)); break; } }
    else if (c === ',' && depth === 1) { out.push(src.slice(from, i)); from = i + 1; }
  }
  return out.map((a) => a.trim());
};

// shortcut: sees only rectangles and zones made interactive in the same statement; hit areas set elsewhere are checked in the browser
const targetOffenders = (file: string, src: string): string[] => {
  const out: string[] = [];
  for (const stmt of src.split(';')) {
    if (!stmt.includes('.setInteractive(')) continue;
    for (const m of stmt.matchAll(/add\.(?:rectangle|zone)\(/g)) {
      const a = args(stmt, m.index + m[0].length - 1);
      const [w, h] = [size(a[2] ?? ''), size(a[3] ?? '')];
      if ((w !== undefined && w < MIN.touch) || (h !== undefined && h < MIN.touch)) out.push(`${file}: target ${w ?? '?'}×${h ?? '?'}`);
    }
  }
  return out;
};

/** Files whose small text is part of a picture. */
const DECORATIVE = new Set([
  'art/placeholder.ts', // the label on a missing picture
]);


describe('sizes', () => {
  it('desktop minimums are the spec\'s, in game pixels', () => {
    expect(MIN).toEqual({ text: 19, label: 19, title: 32, touch: 59 });
    expect(UI).toEqual(MIN); // no window in Node: a desktop
    for (const [w, h] of [[1920, 1080], [1440, 900], [1024, 768], [2560, 1440]]) expect(minFor(w, h)).toBe(MIN);
  });

  it('a phone (short side under 500 CSS px) gets PHONE_MIN at the canvas scale', () => {
    for (const [w, h] of [[844, 390], [390, 844], [667, 375], [932, 430], [568, 320]]) {
      const m = minFor(w, h);
      const css = Math.min(Math.max(w, h), (Math.min(w, h) * 16) / 9) / 1920; // CSS pixels per game pixel, in landscape
      expect(m.text * css, `${w}x${h}`).toBeGreaterThanOrEqual(PHONE_MIN.text);
      expect(m.label * css).toBeGreaterThanOrEqual(PHONE_MIN.text);
      expect(m.touch * css).toBeGreaterThanOrEqual(PHONE_MIN.touch);
      expect(m.title).toBeGreaterThan(m.text);
      for (const k of ['text', 'label', 'title', 'touch'] as const) expect(m[k]).toBeGreaterThanOrEqual(MIN[k]);
    }
    expect(minFor(844, 390)).toEqual(minFor(390, 844)); // the same sizes before and after the turn to landscape
    expect(minFor(844, 390).text).toBe(34); // 12 CSS px on a 693 px wide canvas
  });

  it('reads font sizes', () => {
    expect(fontOffenders('x.ts', '{ fontSize: 18 }{ fontSize: px(13) }{ fontSize: px(14) }')).toEqual(['x.ts: fontSize 18', 'x.ts: fontSize px(13)']);
    expect(fontOffenders('x.ts', '{ fontSize: MIN.label, a }{ fontSize: UI.label }{ fontSize: UI.text }{ fontSize: MIN.text }{ fontSize: TEXT.title * 1.5 }{ fontSize: `${MIN.text}px` }')).toEqual([]);
    expect(fontOffenders('x.ts', '{ fontSize: MIN.label - 2 }{ fontSize: size }')).toEqual(['x.ts: fontSize MIN.label - 2', 'x.ts: fontSize size']);
    expect(fontOffenders('x.ts', '{ fontSize: phone ? px(14) : px(17) }{ fontSize: phone ? px(13) : px(17) }{ fontSize: on ? px(14) : size }'))
      .toEqual(['x.ts: fontSize phone ? px(13) : px(17)', 'x.ts: fontSize on ? px(14) : size']);
  });

  it('reads touch targets', () => {
    expect(targetOffenders('x.ts', 'scene.add.rectangle(0, 0, 360, 40, 0x000000)\n  .setInteractive();')).toEqual(['x.ts: target 360×40']);
    expect(targetOffenders('x.ts', 'add.zone(0, 0, 50, 200).setInteractive();')).toEqual(['x.ts: target 50×200']);
    expect(targetOffenders('x.ts', 'add.rectangle(0, 0, 1920, 1080).setOrigin(0).setInteractive(); add.rectangle(0, 0, MIN.touch, MIN.touch).setInteractive(); add.rectangle(0, 0, 40, 40);')).toEqual([]);
    expect(targetOffenders('x.ts', 'add.rectangle(0, 0, Math.max(360, w), h).setInteractive();')).toEqual([]);
    expect(targetOffenders('x.ts', 'add.rectangle(0, 0, Math.max(360, w), 40).setInteractive();')).toEqual(['x.ts: target ?×40']);
  });

  it('no font or target under MIN', () => {
    const files = readdirSync('src/client', { recursive: true, encoding: 'utf8' }).map((f) => f.replaceAll('\\', '/'))
      .filter((f) => f.endsWith('.ts') && !DECORATIVE.has(f));
    const offenders = files.flatMap((f) => {
      const src = readFileSync(`src/client/${f}`, 'utf8');
      return [...fontOffenders(f, src), ...targetOffenders(f, src)];
    });
    expect(offenders).toEqual([]);
  });
});
