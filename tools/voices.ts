import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { revealScript, verdictId } from '../src/shared/reveal.ts';
import type { Cue, PublicContent } from '../src/shared/content.ts';
import { lineCues, narratorFile, sceneCues, spoken, voiced } from '../src/shared/cues.ts';
import { loadContent } from '../src/shared/validate.ts';

// Gemini text-to-speech through the Interactions API (stray-mystery/docs/phase0/voice-test.md). Flash acts best; gemini-3.8-flash-lite-tts is the live-speech candidate.
// --group <n> saves requests (the daily limit is 100): up to n lines of one voice go in one request, with a long pause
// between them, and the answer is cut at its longest silences into one file per line. A group whose pieces do not fit
// its lines is thrown away and its lines are sent one by one. --items <file.json> --out <dir> renders any lines
// ({id, speaker, text, voice?, note?}), e.g. one line on three voices for an audition. --key 2 uses GEMINI_API_KEY_2 for the whole run; HTTP 429 still stops it.
const MODEL = process.env.VOICE_MODEL ?? 'gemini-3.8-flash-tts'; // VOICE_MODEL=gemini-3.8-flash-lite-tts has its own daily quota
const URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

// The free tier allows 3 requests a minute: one request every 21 seconds stays under it.
export const PACE_MS = Number(process.env.VOICE_PACE_MS ?? 21_000); // free tier: 3 a minute; set VOICE_PACE_MS lower on a paid tier
const nap = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export type Item = { id: string; speaker: string; text: string };
type Voice = { name: string; style: string };

export const NARRATOR = { name: 'Sadachbia', style: 'The house cat, telling his own story: a warm, witty Englishman in his fifties. Amused, a little vain, unhurried, with a twinkle. Storyteller pace.' };
export const HINT_NONE: Item = { id: 'hint-none', speaker: 'poirot', text: 'Continue, mon chat. You are doing well.' };
/** Solve's public lines (content/public/case.json): the Make your case intro and the Verdict greeting. */
const solve = JSON.parse(readFileSync(join(import.meta.dirname, '../content/public/case.json'), 'utf8')) as { intro: string; greeting: string };
export const CASE_VOICED: Item[] = [{ id: 'case-intro', speaker: 'poirot', text: solve.intro }, { id: 'case-greeting', speaker: 'poirot', text: solve.greeting }];
export const publicVoiced = (pub: PublicContent): Item[] => [...voiced(pub), HINT_NONE, ...CASE_VOICED];
/** The reveal's speech lines: the fallback lines, every block's cues, the "you were right" lines (endings.right) and the Verdict lines (endings.verdict). */
export function secretVoiced(pub: PublicContent, endings: unknown): Item[] {
  const rs = revealScript(pub, endings);
  const e = endings as { right?: Record<string, Cue>; verdict?: Record<string, Record<string, string>> };
  return [...[...rs.fallback, ...rs.blocks.flatMap((b) => b.cues), ...Object.values(e.right ?? {})]
    .filter((c) => c.kind === 'speech' && c.id).map((c) => ({ id: c.id!, speaker: c.speaker!, text: c.text })),
  ...Object.entries(e.verdict ?? {}).flatMap(([p, g]) => Object.entries(g).map(([k, text]) => ({ id: verdictId(p, k), speaker: 'poirot', text })))];
}

/** One item per distinct narrator file. exceptCues leaves out the texts of pub.cues (lane E rewrites them). */
export function narratorLines(pub: PublicContent, exceptCues = false): Item[] {
  const core = (t: string) => t === 'core';
  const texts = [
    ...(exceptCues ? [] : Object.values(pub.cues).flat().filter((c) => c.kind === 'cat' && !c.id).map((c) => c.text)), // a cat cue with an id has its own file (the intro)
    ...pub.evidence.filter((e) => core(e.tier)).flatMap((e) => e.states.flatMap((s) => s.subtitles ?? [])),
    ...pub.areas.flatMap((a) => (a.subtitle ? [a.subtitle] : [])),
    ...pub.scenes.filter((sc) => core(sc.tier)).flatMap((sc) => sceneCues(pub, sc.id).filter((c) => c.kind === 'cat').map((c) => c.text)),
    ...pub.lines.filter((l) => core(l.tier)).flatMap((l) => lineCues(pub, l.id).filter((c) => c.kind === 'cat').map((c) => c.text)), // <cat> parts (stage 8)
    ...pub.characters.flatMap((c) => (c.sniff ?? []).map((x) => x.text)),
  ];
  const byFile = new Map<string, Item>();
  for (const text of texts) {
    const file = narratorFile(text);
    if (spoken(text) && !byFile.has(file)) byFile.set(file, { id: file.slice('voices/cat/'.length, -4), speaker: 'cat', text });
  }
  return [...byFile.values()];
}

export const narratorPlan = (pub: PublicContent, exists: (file: string) => boolean, exceptCues = false): { item: Item; file: string }[] =>
  narratorLines(pub, exceptCues).map((item) => ({ item, file: join('assets', narratorFile(item.text)) })).filter((p) => !exists(p.file));

/** Orphans are judged against the full list, so --except-cues never marks a cue file as an orphan. */
export function narratorOrphans(pub: PublicContent, files: string[]): string[] {
  const ids = new Set(narratorLines(pub).map((l) => `${l.id}.mp3`));
  return files.filter((f) => !ids.has(f));
}

const LOG = 'docs/art/voice-spend-log.md';
const stamp = (d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
export const wordCount = (text: string) => spoken(text).replace(/---/g, ' ').split(/\s+/).filter((w) => /\w/.test(w)).length;
/** Which Gemini key a run uses: key 1 is VOICE_API_KEY, --key 2 is GEMINI_API_KEY_2. Never switches by itself: a missing key 2 is an error, not key 1. */
export const KEYS = { '1': 'VOICE_API_KEY', '2': 'GEMINI_API_KEY_2', '3': 'GEMINI_API_KEY_3' } as const;
export function pickKey(which = '1', env: Record<string, string | undefined> = process.env): { key: string; label: string } {
  if (!(which in KEYS)) throw new Error(`--key must be 1, 2 or 3, not ${which}`);
  const name = KEYS[which as keyof typeof KEYS], key = env[name];
  if (!key) throw new Error(`${name} is not set in .env${which !== '1' ? ` (--key ${which} never falls back to another key)` : ''}.`);
  return { key, label: `key ${which}` };
}

export function logCall(id: string, file: string, text: string, log = LOG, keyLabel = 'key 1'): void {
  if (!existsSync(log)) {
    mkdirSync('docs/art', { recursive: true });
    appendFileSync(log, '# Voice calls\n\n| time | model | key | id | file | words |\n| --- | --- | --- | --- | --- | --- |\n');
  }
  appendFileSync(log, `| ${stamp()} | ${MODEL} | ${keyLabel} | ${id} | ${file} | ${wordCount(text)} |\n`);
}

/**
 * Estimated dollars for these lines: 2.44 spoken words a second (measured on the 175 recorded lines), 25 audio tokens a
 * second, gemini-3.8-flash-tts at $9 per million audio tokens until 2026-12-31 and $18 after. Input text is left out (under a cent).
 */
export function estimateUSD(items: Item[], when = new Date()): number {
  const perM = when < new Date('2027-01-01T00:00:00-08:00') ? 9 : 18;
  return (items.reduce((n, i) => n + wordCount(i.text), 0) / 2.44) * 25 * perM / 1e6;
}

/** The spoken text each id-keyed voice file was recorded from: public ids here, reveal ids under content/secret (never in docs/). */
export const TEXTS = { public: 'docs/art/voice-texts.json', secret: 'content/secret/voice-texts.json' };
export const recordedTexts = (file: string): Record<string, string> => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
function noteRecorded(file: string, id: string, text: string): void {
  const all = { ...recordedTexts(file), [id]: spoken(text) };
  writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1) + '\n');
}

export class RateLimited extends Error {}
/** An --items line: `voice` overrides the speaker's voice (an audition), `note` is a delivery direction added to the style, never spoken. */
export type ItemLine = Item & { voice?: Voice; note?: string };
/** Jobs for an --items file, each to <dir>/<id>.mp3; the voice is the speaker's (characters.json, or NARRATOR for "cat") unless the line gives one. */
export function itemJobs(lines: ItemLine[], characters: { id: string; voice?: Voice }[], dir: string): Job[] {
  return lines.map(({ voice: own, note, ...item }) => {
    if (!/^[\w-]+$/.test(item.id ?? '') || typeof item.text !== 'string') throw new Error(`--items: each line needs an id (letters, digits, - or _) and a text: ${JSON.stringify(item)}`);
    const voice = own ?? (item.speaker === 'cat' ? NARRATOR : characters.find((c) => c.id === item.speaker)?.voice);
    if (!voice?.name || !voice.style) throw new Error(`${item.id}: no voice for speaker ${item.speaker}`);
    return { item, voice: note ? { ...voice, style: `${voice.style} ${note}` } : voice, file: join(dir, `${item.id}.mp3`) };
  });
}
export type Job = { item: Item; voice: Voice; file: string };

/** Jobs of one voice (same name and style), in their order, in chunks of up to n: each chunk is one request. */
export function groupJobs(jobs: Job[], n = 1): Job[][] {
  if (n <= 1) return jobs.map((j) => [j]); // one line a request keeps today's order
  const byVoice = new Map<string, Job[]>();
  for (const j of jobs) {
    const k = JSON.stringify([j.voice.name, j.voice.style]);
    byVoice.set(k, [...(byVoice.get(k) ?? []), j]);
  }
  return [...byVoice.values()].flatMap((js) => Array.from({ length: Math.ceil(js.length / n) }, (_, i) => js.slice(i * n, (i + 1) * n)));
}

/**
 * Renders the jobs as batch `batch`, one request per line, or per chunk of `group` lines of one voice, and never sends
 * more than `budget` requests: the run stops before the request that would go past it. HTTP 429 stops the whole run at
 * once (render throws RateLimited). A chunk whose split does not fit its lines costs its request, and its lines go one by one.
 * The spend log gets a section for the batch (date, lines, budget, estimated cost) and the count used at the end.
 */
export async function runBatch(jobs: Job[], o: { batch: string; budget: number; key: string; keyLabel?: string; group?: number; texts?: string; log?: string; out?: (s: string) => void;
  renderFn?: typeof render; groupFn?: (jobs: Job[], key: string) => Promise<boolean>; sleep?: (ms: number) => Promise<void> }): Promise<{ used: number; done: string[]; stopped?: string }> {
  const log = o.log ?? LOG, out = o.out ?? console.log, renderFn = o.renderFn ?? render, groupFn = o.groupFn ?? renderGroup, sleep = o.sleep ?? nap;
  if (!o.batch) throw new Error('--batch <name> is required');
  if (!(Number.isInteger(o.budget) && o.budget > 0)) throw new Error('--budget <requests> must be a whole number above 0');
  const chunks = groupJobs(jobs, o.group ?? 1);
  if (!existsSync(log)) writeFileSync(log, '# Voice calls\n');
  appendFileSync(log, `\n## Batch ${o.batch}, ${stamp()}\n\n${jobs.length} lines: ${jobs.map((j) => j.item.id).join(', ')}. Budget: ${o.budget} requests. `
    + `${(o.group ?? 1) > 1 ? `Grouped: up to ${o.group} lines a request, ${chunks.length} requests planned. ` : ''}`
    + `Estimated cost: $${estimateUSD(jobs.map((j) => j.item)).toFixed(2)} (${MODEL}).\n\n| time | model | key | id | file | words |\n| --- | --- | --- | --- | --- | --- |\n`);
  let used = 0, stopped: string | undefined;
  const done: string[] = [];
  // One request, inside the budget; on a failure it sets `stopped`.
  const send = async <T>(call: () => Promise<T>): Promise<T | undefined> => {
    if (used >= o.budget) { stopped = `budget of ${o.budget} requests reached; ${jobs.length - done.length} lines not rendered`; return; }
    if (used) await sleep(PACE_MS);
    used++;
    try {
      return await call();
    } catch (err) {
      stopped = err instanceof RateLimited ? `HTTP 429, the whole run stopped: ${err.message}` : `${(err as Error).message}`;
    }
  };
  const record = ({ item, file }: Job) => {
    logCall(item.id, file, item.text, log, o.keyLabel);
    if (o.texts) noteRecorded(o.texts, item.id, item.text);
    done.push(item.id);
  };
  for (const chunk of chunks) {
    if (chunk.length > 1) {
      const ok = await send(() => groupFn(chunk, o.key));
      if (stopped) break;
      if (ok) { chunk.forEach(record); continue; }
      const ids = chunk.map((j) => j.item.id).join('+');
      logCall(ids, 'discarded: the split did not fit the lines', chunk.map((j) => j.item.text).join(' '), log, o.keyLabel);
      out(`${ids}: the split did not fit the lines; sending them one by one`);
    }
    for (const j of chunk) {
      await send(() => renderFn(j.item, j.voice, j.file, o.key));
      if (stopped) break;
      record(j);
    }
    if (stopped) break;
  }
  appendFileSync(log, `\nBatch ${o.batch}: ${used} of ${o.budget} requests used, ${done.length} lines rendered${stopped ? `; stopped: ${stopped}` : ''}.\n`);
  out(`${o.batch}: ${used} of ${o.budget} requests used, ${done.length} of ${jobs.length} lines rendered`);
  if (stopped) out(`Stopped: ${stopped}`);
  return { used, done, ...(stopped ? { stopped } : {}) };
}

/** Asked of a grouped request: the gap the splitter cuts at. */
export const GROUP_NOTE = 'Each paragraph is a separate line: pause about two seconds between lines.';

/** The HTTP request for one line, or for several lines of one voice (one paragraph each). No key in it: render() sends the key in a header. */
export function request(lines: Item | Item[], voice: Voice): { url: string; body: unknown } {
  const items = [lines].flat();
  const text = items.map((i) => spoken(i.text)).join('\n\n'), style = items.length > 1 ? `${voice.style} ${GROUP_NOTE}` : voice.style;
  return {
    url: URL,
    body: {
      model: MODEL,
      // The style is the director's note (accent, age, pace, mood): speech_metadata steers the delivery and is never read aloud.
      input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style }] }] }],
      // Streaming sends audio while it is made, so the first chunk shows how soon a live voice could start (layer 2).
      response_format: { type: 'audio', mime_type: 'audio/l16', sample_rate: 24000 },
      generation_config: { speech_config: [{ voice: voice.name }] },
      stream: true,
      store: false,
    },
  };
}

/** Send one request and return its audio (24 kHz mono 16-bit PCM). Throws on a refusal, an error event or a cut-off stream; HTTP 429 throws RateLimited, with no retry. */
async function speak(r: { url: string; body: unknown }, id: string, key: string, fetchFn: typeof fetch, log: (s: string) => void): Promise<Buffer> {
  const start = performance.now();
  const res = await fetchFn(r.url, { method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(r.body) });
  if (res.status === 429) throw new RateLimited(`${id}: HTTP 429 ${await res.text()}`);
  if (!res.ok || !res.body) throw new Error(`${id}: HTTP ${res.status} ${await res.text()}`);
  const chunks: Buffer[] = [];
  let first = 0;
  let done = false;
  const handle = (line: string) => {
    if (line === 'data: [DONE]') done = true;
    if (!line.startsWith('data: ') || done) return;
    const e = JSON.parse(line.slice(6));
    if (e.event_type === 'error') throw new Error(`${id}: ${e.error?.code} ${e.error?.message}`);
    if (e.event_type === 'step.delta' && e.delta?.type === 'audio') {
      first ||= performance.now() - start;
      chunks.push(Buffer.from(e.delta.data, 'base64'));
    }
  };
  let rest = '';
  const decoder = new TextDecoder();
  for await (const bytes of res.body) {
    const lines = (rest + decoder.decode(bytes, { stream: true })).split(/\r?\n/);
    rest = lines.pop()!;
    lines.forEach(handle);
  }
  handle(rest + decoder.decode());
  // A stream that closes without [DONE] was cut off: its audio is incomplete.
  if (!done) throw new Error(`${id}: the stream ended before [DONE]`);
  if (!chunks.length) throw new Error(`${id}: the answer held no audio`);
  const total = (performance.now() - start) / 1000, s = first / 1000;
  log(`${id}: ${s.toFixed(2)} s to first audio, ${total.toFixed(2)} s in all${s < 1.5 ? '' : ' (not under 1.5 s)'}`);
  return Buffer.concat(chunks);
}

/** Write the PCM pieces as MP3s (one channel, 64 kbit/s): all to .part files first, then renamed, so a failed run never leaves a file that later runs skip as done. */
function writeMp3s(pcms: Buffer[], files: string[]): void {
  const parts = files.map((f) => `${f}.part`);
  try {
    pcms.forEach((pcm, i) => execFileSync('ffmpeg', ['-v', 'error', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', 'pipe:0', '-ac', '1', '-b:a', '64k', '-f', 'mp3', '-y', parts[i]], { input: pcm }));
    parts.forEach((p, i) => renameSync(p, files[i]));
  } catch (err) {
    parts.forEach((p) => rmSync(p, { force: true }));
    throw err;
  }
}

/** Render one line to an MP3 and log the seconds to the first audio chunk. On any failure it writes no file. */
export async function render(item: Item, voice: Voice, file: string, key: string, fetchFn: typeof fetch = fetch, log: (s: string) => void = console.log): Promise<void> {
  writeMp3s([await speak(request(item, voice), item.id, key, fetchFn, log)], [file]);
}

/**
 * How long a line may take, in seconds per spoken word. Measured 2026-12-18 on the 220 recordings in assets/voices
 * (ffprobe): 0.26 to 1.47 s a word, median 0.40; the slow ends are short lines (OP4: 2 words, 2.94 s). The band
 * 0.22 x words to 0.8 x words + 1.5 s holds all 220. The band alone misses a cut inside a line, so a cut between lines
 * must be a silence of at least MIN_GAP_S: we ask for about 2 s, and only 1 of the 220 lines has a pause that long
 * inside it (LC4, 1.65 s); the longest pause inside a line is 0.42 s at the median.
 */
export const BAND = { min: 0.22, max: 0.8, extra: 1.5 }, MIN_GAP_S = 1.2;
export type Silence = { start: number; end: number };

/**
 * Where to cut audio of `total` seconds into one piece per line: at the n-1 longest silences inside it, each piece from
 * the end of one gap to the start of the next. 'mismatch' when there are too few long gaps or a piece does not fit its word count.
 */
export function planSplit(silences: Silence[], total: number, words: number[]): [number, number][] | 'mismatch' {
  const gaps = silences.filter((s) => s.start > 0 && s.end < total && s.end - s.start >= MIN_GAP_S)
    .sort((a, b) => (b.end - b.start) - (a.end - a.start)).slice(0, words.length - 1).sort((a, b) => a.start - b.start);
  if (gaps.length !== words.length - 1) return 'mismatch';
  const pieces = words.map((_, i): [number, number] => [i ? gaps[i - 1].end : 0, i < gaps.length ? gaps[i].start : total]);
  return pieces.every(([a, b], i) => b - a >= BAND.min * words[i] && b - a <= BAND.max * words[i] + BAND.extra) ? pieces : 'mismatch';
}

const BYTES_PER_S = 24000 * 2;
/** The silences in 24 kHz mono 16-bit PCM, from ffmpeg's silencedetect (quieter than -40 dB for 0.3 s or more). */
export function silences(pcm: Buffer): Silence[] {
  const r = spawnSync('ffmpeg', ['-f', 's16le', '-ar', '24000', '-ac', '1', '-i', 'pipe:0', '-af', 'silencedetect=noise=-40dB:d=0.3', '-f', 'null', '-'], { input: pcm, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg silencedetect failed: ${r.stderr}`);
  const starts = [...r.stderr.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...r.stderr.matchAll(/silence_end: ([\d.]+)/g)].map((m) => Number(m[1]));
  return starts.map((start, i) => ({ start, end: ends[i] ?? pcm.length / BYTES_PER_S }));
}

/** Cut PCM into one piece per line (words: each line's word count), or 'mismatch'. */
export function splitPcm(pcm: Buffer, words: number[]): Buffer[] | 'mismatch' {
  const plan = planSplit(silences(pcm), pcm.length / BYTES_PER_S, words);
  const at = (t: number) => Math.round(t * 24000) * 2;
  return plan === 'mismatch' ? plan : plan.map(([a, b]) => pcm.subarray(at(a), at(b)));
}

/** Render several lines of one voice in one request and cut the answer into one MP3 per line. False (and no file) when the pieces do not fit the lines. */
export async function renderGroup(jobs: Job[], key: string, fetchFn: typeof fetch = fetch, log: (s: string) => void = console.log): Promise<boolean> {
  const id = jobs.map((j) => j.item.id).join('+');
  const pieces = splitPcm(await speak(request(jobs.map((j) => j.item), jobs[0].voice), id, key, fetchFn, log), jobs.map((j) => wordCount(j.item.text)));
  if (pieces === 'mismatch') return false;
  writeMp3s(pieces, jobs.map((j) => j.file));
  return true;
}

const flag = (argv: string[], name: string) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const only = flag(argv, '--only')?.split(',');
  const batch = flag(argv, '--batch') ?? '', budget = Number(flag(argv, '--budget')), group = Number(flag(argv, '--group') ?? 1), dry = argv.includes('--dry-run');
  const which = flag(argv, '--key') ?? '1';
  const usage = 'Usage: npm run voices -- --batch <name> --budget <requests> [--group <lines a request>] [--key 2] (--only PO1,OP14 [--force] [--secret] | --narrator [--except-cues] | --items <file.json> --out <dir> [--force])'
    + ' | (--only ... | --narrator | --items ... --out ...) [--group <n>] [--key 2] --dry-run';
  if (!(Number.isInteger(group) && group > 0)) {
    console.error(`--group <n> must be a whole number above 0.\n${usage}`);
    process.exit(1);
  }
  const { pub, sec } = loadContent();
  let jobs: Job[], texts: string | undefined;
  const itemsFile = flag(argv, '--items'), outDir = flag(argv, '--out');
  if (itemsFile) {
    if (!outDir) {
      console.error(`--items needs --out <dir>.\n${usage}`);
      process.exit(1);
    }
    jobs = itemJobs(JSON.parse(readFileSync(itemsFile, 'utf8')), pub.characters, outDir).filter((j) => {
      if (!existsSync(j.file) || argv.includes('--force')) return true;
      console.log(`${j.item.id}: skipped, ${j.file} exists (use --force)`);
      return false;
    });
    // The recorded-texts list belongs to the game's voice folder only.
    if (resolve(outDir) === resolve('assets/voices')) texts = TEXTS.public;
    if (!dry) mkdirSync(outDir, { recursive: true });
  } else if (argv.includes('--narrator')) {
    const except = argv.includes('--except-cues');
    const dir = 'assets/voices/cat';
    const plan = narratorPlan(pub, existsSync, except);
    if (dry) {
      const orphans = narratorOrphans(pub, existsSync(dir) ? readdirSync(dir) : []);
      const total = narratorLines(pub, except).length;
      console.log(`${plan.length} to render, ${total - plan.length} exist, ${orphans.length} orphans`);
      orphans.forEach((o) => console.log(o));
    } else mkdirSync(dir, { recursive: true });
    jobs = plan.map(({ item, file }) => ({ item, voice: NARRATOR, file }));
  } else {
    if (!only) {
      console.error(usage);
      process.exit(1);
    }
    // --secret: the reveal lines, which must never go into the public assets folder.
    const secret = argv.includes('--secret');
    const all = secret ? secretVoiced(pub, sec.endings) : publicVoiced(pub);
    const unknown = only.filter((id) => !all.some((v) => v.id === id));
    if (unknown.length) {
      console.error(`No voiced line has the id: ${unknown.join(', ')}`);
      process.exit(1);
    }
    const dir = secret ? 'content/secret/media' : 'assets/voices';
    texts = secret ? TEXTS.secret : TEXTS.public;
    mkdirSync(dir, { recursive: true });
    jobs = [];
    for (const item of all.filter((v) => only.includes(v.id))) {
      const file = join(dir, `${item.id}.mp3`);
      if (existsSync(file) && !argv.includes('--force')) {
        console.log(`${item.id}: skipped, ${file} exists (use --force)`);
        continue;
      }
      const voice = pub.characters.find((c) => c.id === item.speaker)?.voice;
      if (!voice?.name) throw new Error(`${item.speaker} has no voice.name in characters.json`);
      jobs.push({ item, voice, file });
    }
  }
  if (dry) {
    // No network: only the plan of requests.
    const chunks = groupJobs(jobs, group);
    chunks.forEach((c, i) => console.log(`request ${i + 1}: ${c[0].voice.name}: ${c.map((j) => j.file).join(', ')}`));
    console.log(`${jobs.length} lines in ${chunks.length} requests (up to ${group} a request)`);
    const name = KEYS[which as keyof typeof KEYS];
    console.log(name ? `key ${which} (${name}${process.env[name] ? '' : ', not set'})` : `--key must be 1, 2 or 3, not ${which}`);
    process.exit(0);
  }
  if (!batch || !(Number.isInteger(budget) && budget > 0)) {
    console.error(`--batch <name> and --budget <requests> are required.\n${usage}`);
    process.exit(1);
  }
  let picked: { key: string; label: string };
  try {
    picked = pickKey(which);
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
  const r = await runBatch(jobs, { batch, budget, key: picked.key, keyLabel: picked.label, group, texts });
  process.exit(r.stopped ? 1 : 0);
}
