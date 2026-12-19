import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Condition, PublicContent, SecretContent } from './content.ts';
import { CAPTION_WORDS, lineCues, sceneCues, speechCues } from './cues.ts';
import { smellId } from './engine.ts';

const PAGE_BREAK = '\n\n---\n\n';
const MAX_WORDS = 70;
const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

export function validate(pub: PublicContent, sec: SecretContent): string[] {
  const errs: string[] = [];
  const areas = new Set(pub.areas.map((a) => a.id));
  const chars = new Set(pub.characters.map((c) => c.id));
  const evidence = new Map(pub.evidence.map((e) => [e.id, e]));
  const lines = new Map(pub.lines.map((l) => [l.id, l]));
  const scenes = new Map(pub.scenes.map((s) => [s.id, s]));
  // Ids that can enter the notebook: evidence, lines, overheard scenes, ids that auto beats add, and smells (decision 9).
  const notebookIds = new Set([...evidence.keys(), ...lines.keys(), ...scenes.keys(), ...pub.beats.flatMap((b) => b.adds ?? []),
    ...pub.characters.flatMap((c) => (c.sniff ?? []).map((_, n) => smellId(c.id, n)))]);

  const cond = (c: Condition | undefined, where: string): void => {
    if (!c) return;
    if ('found' in c) { if (!notebookIds.has(c.found)) errs.push(`${where}: unknown id ${c.found}`); }
    else if ('shown' in c) {
      if (!evidence.has(c.shown.item)) errs.push(`${where}: unknown id ${c.shown.item}`);
      if (!chars.has(c.shown.to)) errs.push(`${where}: unknown character ${c.shown.to}`);
    } else if ('visited' in c) { if (!areas.has(c.visited)) errs.push(`${where}: unknown area ${c.visited}`); }
    else if ('here' in c) { if (!areas.has(c.here)) errs.push(`${where}: unknown area ${c.here}`); }
    else if ('poirot' in c) { if (!areas.has(c.poirot)) errs.push(`${where}: unknown area ${c.poirot}`); }
    else if ('all' in c) c.all.forEach((x) => cond(x, where));
    else if ('any' in c) c.any.forEach((x) => cond(x, where));
    else if ('not' in c) cond(c.not, where);
  };
  const leaves = (c: Condition | undefined): Condition[] =>
    !c ? [] : 'all' in c ? c.all.flatMap(leaves) : 'any' in c ? c.any.flatMap(leaves) : 'not' in c ? leaves(c.not) : [c];
  // The ids an event's call waits on: the event has ended once one is found (EV2 ends with PO4).
  const eventEnds = new Set(Object.values(pub.events).flatMap((ev) => leaves(ev.call?.done).flatMap((x) => ('found' in x ? [x.found] : []))));
  const card = (text: string, where: string): void => {
    const pages = text.split(PAGE_BREAK);
    if (pages.some((p) => words(p) > MAX_WORDS)) errs.push(`${where}: text over ${MAX_WORDS} words without a page break`);
  };

  if (!areas.has(pub.intro.startArea)) errs.push(`intro: unknown start area ${pub.intro.startArea}`);
  for (const a of pub.areas) {
    if (!a.tag?.trim() || a.tag.length > a.name.length) errs.push(`${a.id}: a door tag name, no longer than the name`);
    if (a.shutTag !== undefined && (!a.shutTag.trim() || a.shutTag.length > 30)) errs.push(`${a.id}: a shut door's tag, at most 30 characters`);
    a.connects.forEach((c) => { if (!areas.has(c)) errs.push(`${a.id}: unknown area ${c}`); });
    cond(a.needs, a.id);
    cond(a.poirotNeeds, a.id);
  }
  for (const e of pub.evidence) {
    if (!areas.has(e.area)) errs.push(`${e.id}: unknown area ${e.area}`);
    e.related.forEach((r) => { if (!chars.has(r)) errs.push(`${e.id}: unknown related character ${r}`); });
    cond(e.needs, e.id);
    e.states.forEach((s) => { cond(s.when, e.id); card(s.text, e.id); });
    // A document shows its own words in its hand: each line of docText must be copied from the item's text.
    if (!e.document !== !e.docText) errs.push(`${e.id}: document and docText go together`);
    for (const part of e.docText?.split(/\n+(?:---\n+)?/) ?? []) {
      if (!e.states.some((s) => s.text.replace(/\*\*/g, '').includes(part))) errs.push(`${e.id}: docText "${part.slice(0, 30)}" is not in its text`);
    }
  }
  for (const l of pub.lines) {
    if (!chars.has(l.speaker)) errs.push(`${l.id}: speaker ${l.speaker} is not in characters`);
    cond(l.needs, l.id);
    card(l.text, l.id);
  }
  for (const s of pub.scenes) {
    if (!areas.has(s.area)) errs.push(`${s.id}: unknown area ${s.area}`);
    cond(s.needs, s.id);
    s.beats.forEach((b) => {
      if (b.speaker !== undefined && !chars.has(b.speaker)) errs.push(`${s.id}: speaker ${b.speaker} is not in characters`);
      card(b.text, s.id);
    });
  }
  for (const b of pub.beats) {
    cond(b.needs, b.id);
  }
  for (const c of pub.characters) {
    c.positions.forEach((p) => {
      if (p.area !== '' && !areas.has(p.area)) errs.push(`${c.id}: unknown area ${p.area}`); // '': off the map (R5)
      cond(p.when, c.id);
      // R7: one place per act, moved only by scenes and events: a position waits on an act, an event flag, or an event's end.
      const bad = leaves(p.when).filter((x) => !('act' in x) && !('flag' in x && pub.events[x.flag]) && !('found' in x && eventEnds.has(x.found)));
      if (bad.length) errs.push(`${c.id}: a position waits on ${JSON.stringify(bad[0])}, not on an act or event`);
    });
    c.sniff?.forEach((s) => { cond(s.when, c.id); card(s.text, c.id); });
    // A profile fact or answer must come from a core item, line or scene, so every player can find it.
    const p = c.profile;
    const sources = p ? [...[...(p.where ?? []), ...(p.gain ?? []), ...(p.known ?? [])].flatMap((f) => [f.source, ...(f.also ?? [])]), ...(p.questions ?? []).flatMap((q) => q.answeredBy ?? [])] : [];
    const tier = (id: string) => (evidence.get(id) ?? lines.get(id) ?? scenes.get(id))?.tier;
    for (const id of sources) {
      if (id === 'intro') continue; // told in the opening (R8)
      if (tier(id) !== 'core') errs.push(`${c.id} profile: ${id} is not a core item, line or scene`);
    }
    // A question shows once any of its raisers is found: at least one is core, so every player sees it.
    for (const q of p?.questions ?? []) {
      for (const id of q.raisedBy ?? []) if (!tier(id)) errs.push(`${c.id} profile: question raiser ${id} does not exist`);
      if (q.raisedBy && !q.raisedBy.some((id) => tier(id) === 'core')) errs.push(`${c.id} profile: "${q.text}" has no core raiser`);
    }
  }
  for (const a of pub.acts) {
    cond(a.opensWhen, `act ${a.n}`);
    if (!a.stake?.trim()) errs.push(`act ${a.n}: a stake line for the act screen`);
    if ('backstopMinutes' in a) errs.push(`act ${a.n}: no act timers (R6)`);
    a.events.forEach((ev) => { if (!pub.events[ev]) errs.push(`act ${a.n}: unknown event ${ev}`); });
  }
  for (const [id, ev] of Object.entries(pub.events)) {
    ev.steps.forEach((st) => card(st.text, id));
    if (ev.area && !areas.has(ev.area)) errs.push(`${id}: unknown area ${ev.area}`);
    if (ev.call) {
      card(`${ev.call.text} ${ev.call.prompt}`, id);
      cond(ev.call.done, id);
      if (!ev.area) errs.push(`${id}: a call needs an area`);
    }
  }
  for (const h of pub.hints) { cond(h.when, h.id); card(h.soft, h.id); card(h.firm, h.id); if (h.reason) card(h.reason, h.id); }

  for (const [key, list] of Object.entries(pub.cues)) {
    list.forEach((c, i) => {
      const where = `cues ${key}[${i}]`;
      if (!c.text?.trim()) errs.push(`${where}: no text`);
      if (c.kind === 'speech') {
        if (!chars.has(c.speaker ?? '')) errs.push(`${where}: unknown speaker ${c.speaker}`);
        if (!c.id) errs.push(`${where}: a speech cue needs an id`);
      } else if (!c.id && words(c.text ?? '') > CAPTION_WORDS) errs.push(`${where}: over ${CAPTION_WORDS} words`); // a recorded cat line (the intro's) is paged instead
    });
  }
  // One voice file per id, so every speech cue with that id must say the same words.
  const voiceText = new Map<string, string>();
  for (const c of speechCues(pub)) {
    if (!c.id) continue;
    if (voiceText.has(c.id) && voiceText.get(c.id) !== c.text) errs.push(`voice ${c.id}: two texts share this id`);
    voiceText.set(c.id, c.text);
  }
  const subtitle = (t: string, where: string) => { if (words(t) > CAPTION_WORDS) errs.push(`${where}: subtitle over ${CAPTION_WORDS} words`); };
  pub.evidence.forEach((e) => e.states.forEach((s) => s.subtitles?.forEach((t) => subtitle(t, e.id))));
  pub.areas.forEach((a) => { if (a.subtitle !== undefined) subtitle(a.subtitle, a.id); });

  // Clue words (proposal 2.4.1): each must be in its original text, and in the subtitles or cues that replace it.
  const cueTexts = (...keys: string[]) => keys.flatMap((k) => pub.cues[k] ?? []).map((c) => c.text);
  for (const [key, clueWords] of Object.entries(sec.clues)) {
    const ev = evidence.get(key), area = pub.areas.find((a) => a.id === key), event = pub.events[key];
    const source = ev ? ev.states.map((s) => s.text.replace(/\*\*/g, '')) // without the card's **key words** marks
      : lines.has(key) ? [lines.get(key)!.text]
      : scenes.has(key) ? scenes.get(key)!.beats.map((b) => b.text)
      : area ? [area.text]
      : key === 'intro' ? [pub.intro.wake, pub.intro.drawer, pub.intro.opening]
      : event ? event.steps.map((s) => s.text) : undefined;
    if (!source) { errs.push(`clues: unknown id ${key}`); continue; }
    for (const w of clueWords) {
      const has = (t: string) => t.toLowerCase().includes(w.toLowerCase());
      if (!source.some(has)) errs.push(`${key}: clue word "${w}" is not in the text`);
      // Each delivered text that stands in for the original; none means the full card still shows.
      const delivered = ev ? ev.states.filter((s) => has(s.text) && s.subtitles).map((s) => s.subtitles!.join(' '))
        : lines.has(key) ? [lineCues(pub, key).map((c) => c.text).join(' ')]
        : scenes.has(key) ? [sceneCues(pub, key).map((c) => c.text).join(' ')]
        : area?.subtitle !== undefined ? [area.subtitle]
        : key === 'intro' ? [cueTexts('intro:film', 'intro:live').join(' ')] // the intro that plays (the remake: the film, then live in the passage)
        : event && pub.cues[key] ? [cueTexts(key).join(' ')] : [];
      if (delivered.some((t) => !has(t))) errs.push(`${key}: clue word "${w}" is not delivered`);
    }
  }

  for (const id of sec.routes.gates) {
    if (!evidence.has(id) && !lines.has(id)) errs.push(`routes gates: unknown id ${id}`);
  }
  for (const r of sec.routes.conclusions) {
    if (!['who', 'how', 'why'].includes(r.part)) errs.push(`routes (${r.conclusion}): part must be who, how or why`);
    for (const id of r.routes.flat()) {
      // A state route (S17): `seen:E07:2` names a state the item has; `E35:planted` a flag one of its states sets.
      const seen = id.match(/^seen:(\w+):(\d+)$/);
      const owner = seen ? seen[1] : id.includes(':') ? id.split(':')[0] : id;
      const item = evidence.get(owner) ?? lines.get(owner) ?? scenes.get(owner);
      if (!item) errs.push(`routes (${r.conclusion}): unknown id ${id}`);
      else if (item.tier !== 'core') errs.push(`routes (${r.conclusion}): ${id} is not core`);
      else if (seen && !evidence.get(owner)?.states[Number(seen[2])]) errs.push(`routes (${r.conclusion}): ${owner} has no state ${seen[2]}`);
      else if (!seen && id.includes(':') && !evidence.get(owner)?.states.some((st) => st.setsFlags?.includes(id))) errs.push(`routes (${r.conclusion}): no state of ${owner} sets ${id}`);
    }
  }
  for (const b of pub.beats) for (const id of b.waits ?? []) if (!evidence.has(id)) errs.push(`${b.id}: waits for unknown item ${id}`);
  return errs;
}

export function loadContent(dir = 'content'): { pub: PublicContent; sec: SecretContent } {
  const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
  const load = (sub: string, names: string[]) =>
    Object.fromEntries(names.map((n) => [n, read(join(dir, sub, `${n}.json`))]));
  return {
    pub: load('public', ['intro', 'areas', 'evidence', 'lines', 'scenes', 'beats', 'acts', 'hints', 'characters', 'events', 'cues', 'timeline']) as unknown as PublicContent,
    sec: { ...load('secret', ['hidden', 'solution', 'routes', 'endings', 'spoilers', 'clues']) } as unknown as SecretContent,
  };
}
