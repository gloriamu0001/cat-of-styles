import { describe, expect, it } from 'vitest';
import { notebookSlots } from '../src/client/panels/model.ts';
import { allPlayed, asPlayed, cardBullets, conversationRows, foundFirst, holdBack, played, quotesInFull, readLabel } from '../src/client/panels/notebookModel.ts';
import { apply } from '../src/shared/engine.ts';
import { newGame } from '../src/shared/engine.ts';
import { loadContent } from '../src/shared/validate.ts';

const { pub } = loadContent();
const s0 = newGame(pub, 0);

describe('notebook (step 5.7)', () => {
  it('shows found items first, in finding order, then the empty frames', () => {
    const s = { ...s0, notebook: ['E36', 'JC1', 'E01', 'E14'] };
    const slots = foundFirst(notebookSlots(pub, s), s.notebook);
    expect(slots).toHaveLength(23); // with Mary's night visit (stage 8, R9)
    expect(slots.slice(0, 3).map((x) => x.id)).toEqual(['E36', 'E01', 'E14']);
    expect(slots.slice(3).every((x) => !x.image)).toBe(true);
    expect(slots.find((x) => x.newest)?.id).toBe('E14');
  });
  it('has a Conversations row per person met, with the topics heard in finding order', () => {
    expect(conversationRows(pub, s0)).toEqual([]);
    const rows = conversationRows(pub, { ...s0, notebook: ['DO5', 'JC1', 'DO3', 'DO5'] });
    expect(rows.map((r) => r.id)).toEqual(['john', 'dorcas'].sort((a, b) => pub.characters.findIndex((c) => c.id === a) - pub.characters.findIndex((c) => c.id === b)));
    const dorcas = rows.find((r) => r.id === 'dorcas')!;
    expect(dorcas.topics).toEqual(['How did Emily take her tonic?', 'What happened after the quarrel?']);
  });
  it('shows a conversation only once it has played (board 17)', () => {
    // A topic whose reply also fires a beat: both are in the state at once, but the notebook waits for each to play.
    const out = apply(pub, s0, { type: 'topic', speaker: 'dorcas', line: 'DO5' }, 0);
    holdBack(out.added);
    expect(asPlayed(out.state.notebook)).toEqual(out.state.notebook.filter((id) => !out.added.includes(id)));
    played('DO5');
    expect(asPlayed(out.state.notebook)).toContain('DO5');
    allPlayed(); // the room idle with nothing queued: nothing stays hidden
    expect(asPlayed(out.state.notebook)).toEqual(out.state.notebook);
  });
  it("names each document on its card's button (board 08: Read the label)", () => {
    for (const e of pub.evidence.filter((x) => x.document)) expect(readLabel(e.id), e.id).not.toBe('Read the paper');
    expect(readLabel('E13')).toBe('Read the label');
  });
  it('shows the "Read the …" button only when the card does not quote the paper in full (stage 5c rule 6)', () => {
    expect(quotesInFull("A label says: '**Bromide powders**. One at bedtime.' That is all.", 'Bromide powders. One at bedtime.')).toBe(true);
    expect(quotesInFull("A label says: 'Bromide powders.'", 'Bromide powders. One at bedtime.')).toBe(false);
    expect(quotesInFull('First. Then: second.', 'First.\n---\nsecond.')).toBe(true);
  });
  it('marks the tonic bottle\'s key words (stage 5c rule 5)', () => {
    const bold = cardBullets(pub.evidence.find((e) => e.id === 'E14')!.states[0].text).flat().filter((r) => r.bold).map((r) => r.text);
    for (const w of ['empty', 'strychnine solution', '12 doses', 'Supplied 5th July', 'Bitter']) expect(bold).toContain(w);
    expect(bold.some((b) => b.includes('crystals'))).toBe(true);
  });
  it('cuts a card text into bullets: a sentence each, quotations whole, key words bold (board 08)', () => {
    const plain = (b: ReturnType<typeof cardBullets>) => b.map((r) => r.map((x) => x.text).join(''));
    expect(plain(cardBullets("A label says: 'Bromide powders. One at bedtime. Mrs Inglethorp.' No chemist's name is on it.")))
      .toEqual(["A label says: 'Bromide powders. One at bedtime. Mrs Inglethorp.'", "No chemist's name is on it."]);
    expect(plain(cardBullets('You sniff the neck, and it twitches. Bitter. Terribly bitter.\n\n---\n\nThe end is cut clean.')))
      .toEqual(['You sniff the neck, and it twitches. Bitter. Terribly bitter.', 'The end is cut clean.']);
    expect(plain(cardBullets('标签上写着：“安眠药粉。睡前一包。”上面没有印药房的名字。'))).toEqual(['标签上写着：“安眠药粉。睡前一包。”', '上面没有印药房的名字。']);
    expect(cardBullets('It smells of **coffee, a whole cupful**. Then **more**.')).toEqual([[{ text: 'It smells of ', bold: false }, { text: 'coffee, a whole cupful', bold: true }, { text: '. Then ', bold: false }, { text: 'more', bold: true }, { text: '.', bold: false }]]);
    for (const e of pub.evidence) for (const st of e.states) // no word lost, none doubled
      expect(plain(cardBullets(st.text)).join(' ').replace(/\s+/g, ' '), e.id).toBe(st.text.replace(/\*\*/g, '').replace(/\s*\n\s*---\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim());
  });
});
