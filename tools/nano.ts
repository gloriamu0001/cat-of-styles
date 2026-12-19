// Nano Banana image helper. Every call is a row in the ledger (tools/art/ledger.ts); a batch stops at the budget Gloria approved for it.
// Usage: node --env-file=.env tools/nano.ts --batch <name> --budget <USD> --id <id> --prompt "..." [--ref a.png ...] [--model gemini-nano-banana-3] [--aspect 9:16] [--size 2K] [--transparent] [--out .superpowers/art-raw/nano/<batch>]
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { budgetStop, LEDGER, LEDGER_HEAD } from './art/ledger.ts';

const PRICE: Record<string, number> = { 'gemini-nano-banana-3': 0.0504, 'gemini-3-pro-image': 0.134 }; // 2K output, USD

const { values: a } = parseArgs({
  options: {
    batch: { type: 'string' }, budget: { type: 'string' }, id: { type: 'string' }, prompt: { type: 'string' }, ref: { type: 'string', multiple: true, default: [] },
    model: { type: 'string', default: 'gemini-nano-banana-3' }, aspect: { type: 'string' }, size: { type: 'string', default: '2K' },
    transparent: { type: 'boolean', default: false }, out: { type: 'string' },
  },
});
if (!a.batch || !a.budget) throw new Error('--batch and --budget (USD Gloria approved for this batch) are required');
if (!a.id || !a.prompt) throw new Error('--id and --prompt are required');
const budget = Number(a.budget);
if (!(budget > 0)) throw new Error('--budget must be a positive number of USD');
const out = a.out ?? join('.superpowers/art-raw/nano', a.batch);
const key = process.env.VOICE_API_KEY;
if (!key) throw new Error('VOICE_API_KEY is not set in .env.');

mkdirSync(out, { recursive: true });
if (!existsSync(LEDGER)) writeFileSync(LEDGER, LEDGER_HEAD);
const stop = budgetStop(readFileSync(LEDGER, 'utf8'), a.batch, PRICE[a.model!] ?? 0.15, budget);
if (stop) throw new Error(stop);

const mime = (f: string) => (extname(f).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg');
const parts = [{ text: a.prompt }, ...a.ref!.map((f) => ({ inline_data: { mime_type: mime(f), data: readFileSync(f).toString('base64') } }))];
const imageConfig: Record<string, string> = { imageSize: a.size! };
if (a.aspect) imageConfig.aspectRatio = a.aspect;
if (a.transparent) imageConfig.background = 'transparent';
const body = { contents: [{ parts }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig } };

const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${a.model}:generateContent`, {
  method: 'POST', headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const json = await res.json();
const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
const img = json.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData || p.inline_data);
if (!res.ok || !img) {
  const why = (json.error?.message ?? json.candidates?.[0]?.finishReason ?? 'no image').replace(/\|/g, '/').slice(0, 160);
  appendFileSync(LEDGER, `| ${now} | ${a.batch} | ${a.model} | ${a.size} | ${a.id} | ERROR ${res.status}: ${why} | 0 |\n`);
  console.error(`${a.id}: HTTP ${res.status} ${JSON.stringify(json).slice(0, 800)}`);
  process.exit(1);
}
const d = img.inlineData ?? img.inline_data;
const file = join(out, `${a.id}${d.mimeType === 'image/png' || d.mime_type === 'image/png' ? '.png' : '.jpg'}`);
writeFileSync(file, Buffer.from(d.data, 'base64'));
appendFileSync(LEDGER, `| ${now} | ${a.batch} | ${a.model} | ${a.size} | ${a.id} | ${file.split('/').pop()} | ${PRICE[a.model!] ?? 0.15} |\n`);
const text = json.candidates[0].content.parts.filter((p: any) => p.text).map((p: any) => p.text).join(' ');
console.log(`${a.id}: saved ${file}${text ? ` (model said: ${text.slice(0, 200)})` : ''}`);
