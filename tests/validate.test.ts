import { describe, expect, it } from 'vitest';
import type { Cue, PublicContent, SecretContent } from '../src/shared/content.ts';
import { loadContent, validate } from '../src/shared/validate.ts';

function fixture() {
  const pub: PublicContent = {
    intro: { catName: 'Crumpet', titleCaption: '', startArea: 'A01', wake: '', drawer: '', opening: '', howToPlay: '' },
    areas: [
      { id: 'A01', name: 'Hall', tag: 'Hall', text: 'A hall.', connects: ['A02'] },
      { id: 'A02', name: 'Study', tag: 'Study', text: 'A study.', connects: ['A01'] },
    ],
    evidence: [
      { id: 'E1', name: 'Cup', area: 'A01', tier: 'core', ability: ['inspect'], related: [], states: [{ text: 'A cup.' }] },
    ],
    lines: [{ id: 'PO1', speaker: 'poirot', topic: 'cup', tier: 'core', text: 'Ah, the cup.' }],
    scenes: [], beats: [], acts: [], hints: [],
    characters: [{ id: 'poirot', name: 'Poirot', positions: [{ area: 'A01' }] }],
    events: {}, cues: {}, timeline: [],
  };
  const sec: SecretContent = {
    hidden: {}, solution: { who: ['poirot'], how: 'E', why: 'A', half: { how: [], why: [] }, coreChain: ['E1'] },
    routes: { gates: [], conclusions: [{ conclusion: 'how', part: 'how', routes: [['E1']], minIndependent: 2 }] },
    spoilers: [], clues: {}, endings: {},
  };
  return { pub, sec };
}
const words = (n: number) => Array(n).fill('word').join(' ');

describe('validate', () => {
  it('accepts the minimal valid fixture', () => {
    const { pub, sec } = fixture();
    expect(validate(pub, sec)).toEqual([]);
  });
  it('rejects an evidence item whose area does not exist', () => {
    const { pub, sec } = fixture();
    pub.evidence[0]!.area = 'A99';
    expect(validate(pub, sec).join('\n')).toContain('E1');
  });
  it('rejects a condition that references an unknown id', () => {
    const { pub, sec } = fixture();
    pub.evidence[0]!.needs = { all: [{ found: 'E99' }] };
    expect(validate(pub, sec).join('\n')).toContain('E99');
  });
  it('rejects a card over 70 words', () => {
    const a = fixture();
    a.pub.evidence[0]!.states[0]!.text = words(71);
    expect(validate(a.pub, a.sec).join('\n')).toContain('E1');
    const b = fixture();
    b.pub.lines[0]!.text = words(71);
    expect(validate(b.pub, b.sec).join('\n')).toContain('PO1');
    const c = fixture(); // pages of 70 or fewer are allowed
    c.pub.lines[0]!.text = `${words(70)}\n\n---\n\n${words(70)}`;
    expect(validate(c.pub, c.sec)).toEqual([]);
    const d = fixture(); // a page over 70 is not
    d.pub.lines[0]!.text = `${words(70)}\n\n---\n\n${words(71)}`;
    expect(validate(d.pub, d.sec).join('\n')).toContain('PO1');
  });
  it('a document needs its exact words, copied from its own text', () => {
    const a = fixture();
    a.pub.evidence[0]!.document = 'print';
    expect(validate(a.pub, a.sec).join('\n')).toContain('E1'); // no docText
    const b = fixture();
    Object.assign(b.pub.evidence[0]!, { document: 'print', states: [{ text: "A label: 'One cup.' And: 'Two cups.'" }], docText: 'One cup.\nTwo cups.' });
    expect(validate(b.pub, b.sec)).toEqual([]);
    const c = fixture(); // words that are not in the item's text
    Object.assign(c.pub.evidence[0]!, { document: 'print', docText: 'Three cups.' });
    expect(validate(c.pub, c.sec).join('\n')).toContain('E1');
    const d = fixture(); // docText without a hand
    d.pub.evidence[0]!.docText = 'A cup.';
    expect(validate(d.pub, d.sec).join('\n')).toContain('E1');
  });
  it('rejects a line whose speaker is not in characters', () => {
    const { pub, sec } = fixture();
    pub.lines[0]!.speaker = 'nobody';
    expect(validate(pub, sec).join('\n')).toContain('PO1');
  });
  it('rejects a routes entry that names a missing or non-core id', () => {
    const a = fixture();
    a.sec.routes.conclusions[0]!.routes = [['E99']];
    expect(validate(a.pub, a.sec).join('\n')).toContain('E99');
    const b = fixture();
    b.pub.evidence[0]!.tier = 'extra';
    expect(validate(b.pub, b.sec).join('\n')).toContain('E1');
    const c = fixture();
    c.sec.routes.gates = ['E98'];
    expect(validate(c.pub, c.sec).join('\n')).toContain('E98');
    const d = fixture();
    d.sec.routes.gates = ['E1'];
    expect(validate(d.pub, d.sec)).toEqual([]);
  });
  it('checks related ids against characters', () => {
    const a = fixture();
    a.pub.evidence[0]!.related = ['poirot'];
    expect(validate(a.pub, a.sec)).toEqual([]);
    const b = fixture();
    b.pub.evidence[0]!.related = ['PO1'];
    expect(validate(b.pub, b.sec).join('\n')).toContain('PO1');
  });
  it('treats overheard scenes as notebook ids and route items', () => {
    const { pub, sec } = fixture();
    pub.scenes = [{ id: 'S1', area: 'A01', tier: 'core', needs: { found: 'E1' }, beats: [{ speaker: 'poirot', text: 'Hm.' }, { text: 'A pause.' }] }];
    pub.areas[1]!.needs = { found: 'S1' };
    pub.characters[0]!.sniff = [{ text: 'Cologne.' }, { when: { found: 'S1' }, text: 'Cologne and ink.' }];
    sec.routes.conclusions[0]!.routes = [['E1'], ['S1']];
    expect(validate(pub, sec)).toEqual([]);
    pub.areas[1]!.needs = { found: 'S9' };
    pub.characters[0]!.sniff![1]!.when = { found: 'S8' };
    expect(validate(pub, sec).join('\n')).toMatch(/S9[\s\S]*S8|S8[\s\S]*S9/);
  });
  it('checks the intro start area', () => {
    const { pub, sec } = fixture();
    pub.intro.startArea = 'A99';
    expect(validate(pub, sec).join('\n')).toContain('intro: unknown start area A99');
  });
  it('checks the area in a here condition', () => {
    const { pub, sec } = fixture();
    pub.evidence[0]!.needs = { here: 'A02' };
    expect(validate(pub, sec)).toEqual([]);
    pub.evidence[0]!.needs = { not: { here: 'A99' } };
    expect(validate(pub, sec).join('\n')).toContain('A99');
  });
});

describe('validate: clue words and cue lists', () => {
  const { pub, sec } = loadContent();
  it('a clue word missing from a subtitle is an error', () => {
    const bad = structuredClone(pub);
    bad.cues['intro:film'] = bad.cues['intro:film'].map((c) => ({ ...c, text: c.text.replace('stale sugar', 'old sugar') }));
    expect(validate(bad, sec).join('\n')).toContain('intro: clue word "stale sugar" is not delivered');
  });
  it('a clue word that is not in the original text is an error', () => {
    expect(validate(pub, { ...sec, clues: { ...sec.clues, E05: ['zebra'] } }).join('\n')).toContain('E05: clue word "zebra" is not in the text');
  });
  it('a speech cue needs a known speaker and an id; every cue needs words', () => {
    const bad = structuredClone(pub);
    bad.cues.film = [{ kind: 'speech', text: 'Hello.', speaker: 'nobody' }, { kind: 'cat', text: ' ' }];
    const errs = validate(bad, sec).join('\n');
    expect(errs).toContain('cues film[0]: unknown speaker nobody');
    expect(errs).toContain('cues film[0]: a speech cue needs an id');
    expect(errs).toContain('cues film[1]: no text');
  });
  it('a clue word in a line must be in the line', () => {
    expect(validate(pub, { ...sec, clues: { ...sec.clues, PO2: ['zebra'] } }).join('\n')).toContain('PO2: clue word "zebra" is not in the text');
  });
  it('two speech cues with the same voice id must have the same text', () => {
    const bad = structuredClone(pub);
    bad.cues.wake = [...bad.cues.wake, { kind: 'speech', id: 'PO1', speaker: 'poirot', text: 'Something else.' }];
    expect(validate(bad, sec).join('\n')).toContain('voice PO1: two texts share this id');
    expect(validate(pub, sec)).toEqual([]);
  });
  it('a clue word in a line or scene must also be in what plays', () => {
    const errs = validate(pub, { ...sec, clues: { ...sec.clues, PO2: ['row.* Order'], S4: ['moves. Then'] } }).join('\n');
    expect(errs).toContain('PO2: clue word "row.* Order" is not delivered');
    expect(errs).not.toContain('S4: clue word');
  });
  it('a cue with no text at all is reported, not thrown', () => {
    const bad = structuredClone(pub);
    bad.cues.wake = [{ kind: 'cat' } as Cue];
    expect(validate(bad, sec).join('\n')).toContain('cues wake[0]: no text');
  });
  it('a find, a room or an event that drops a clue word from its subtitles is an error', () => {
    const bad = structuredClone(pub);
    const e05 = bad.evidence.find((e) => e.id === 'E05')!.states[0]!;
    e05.subtitles = e05.subtitles!.map((t) => t.replace('two clean pieces', 'two bits'));
    bad.areas.find((a) => a.id === 'A09')!.subtitle = 'I woke here, by the little table.';
    bad.cues.EV2 = bad.cues.EV2.map((c) => ({ ...c, text: c.text.replace('bay rum', 'soap') }));
    const errs = validate(bad, sec).join('\n');
    expect(errs).toContain('E05: clue word "two clean pieces" is not delivered');
    expect(errs).toContain('A09: clue word "swing door" is not delivered');
    expect(errs).toContain('EV2: clue word "bay rum" is not delivered');
  });
  it('clue words for an id that does not exist are an error', () => {
    expect(validate(pub, { ...sec, clues: { ...sec.clues, Z99: ['x'] } }).join('\n')).toContain('clues: unknown id Z99');
  });
  it('a cat subtitle or caption cue is at most 12 words unless it is speech', () => {
    const bad = structuredClone(pub);
    bad.cues.wake = [{ kind: 'cat', text: 'a b c d e f g h i j k l m' }];
    expect(validate(bad, sec).join('\n')).toContain('cues wake[0]: over 12 words');
  });
});
