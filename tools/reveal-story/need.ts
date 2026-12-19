// Lists the reveal lines that need a recording: no file yet, or a file recorded from an older text.
import { existsSync } from 'node:fs';
import { loadContent } from '../../src/shared/validate.ts';
import { recordedTexts, secretVoiced, TEXTS, estimateUSD, wordCount } from '../voices.ts';
import { spoken } from '../../src/shared/cues.ts';
const { pub, sec } = loadContent() as any;
const texts = recordedTexts(TEXTS.secret);
const need = secretVoiced(pub, sec.endings).filter((v) => !existsSync(`content/secret/media/${v.id}.mp3`) || (texts[v.id] !== undefined && spoken(texts[v.id]) !== spoken(v.text)));
for (const v of need) console.log(`${v.id}\t${v.speaker}\t${existsSync(`content/secret/media/${v.id}.mp3`) ? 'reword' : 'new'}\t${v.text}`);
console.error(`${need.length} lines, ${need.reduce((n, v) => n + wordCount(v.text), 0)} words`);
