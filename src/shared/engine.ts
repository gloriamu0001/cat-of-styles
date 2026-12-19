import type { Action, Busy, CasePart, Condition, Evidence, EvidenceState, GameEvent, GameState, Hint, Outcome, PublicContent, Scene } from './content.ts';

/** Where Poirot waits when an act sends him out of a room (R4, R5). */
const HALL = 'A01';
/** A waiting call sounds this often (case bible 4.3: "every twenty seconds"). */
export const CALL_REPEAT_MS = 20_000;
// Visits and fired auto beats are kept as flags, so GameState stays as Task 1 defined it.
const VISITED = 'visited:';
const FIRED = 'beat:';
const SEEN = 'seen:'; // `seen:E36:1`: the cat has looked at E36 in its state 1
/** Set once Solve opens (D3): the flag the client greys Solve by, and the `ready` event that brings Poirot's notice. */
export const SOLVE_READY = 'solve-ready';

export function evaluate(c: Condition, s: GameState): boolean {
  if ('found' in c) return s.notebook.includes(c.found);
  if ('shown' in c) return s.shown.some((x) => x.item === c.shown.item && x.to === c.shown.to);
  if ('flag' in c) return s.flags.includes(c.flag);
  if ('act' in c) return s.act >= c.act;
  if ('visited' in c) return s.flags.includes(VISITED + c.visited);
  if ('here' in c) return s.area === c.here;
  if ('poirot' in c) return s.poirot === c.poirot;
  if ('all' in c) return c.all.every((x) => evaluate(x, s));
  if ('any' in c) return c.any.some((x) => evaluate(x, s));
  return !evaluate(c.not, s);
}

const holds = (c: Condition | undefined, s: GameState) => !c || evaluate(c, s);

/** The last entry whose `when` holds (evidence states, positions, sniffs), or undefined. */
export function current<T extends { when?: Condition }>(list: T[] | undefined, s: GameState): T | undefined {
  return list?.findLast((x) => holds(x.when, s));
}

/** The state the cat last looked at the item in, so a planted change shows only once it looks again; the current one in a save from before. */
export function seenState(e: Evidence | undefined, s: GameState): EvidenceState | undefined {
  const i = e?.states.findLastIndex((_, n) => s.flags.includes(`${SEEN}${e.id}:${n}`)) ?? -1;
  return i >= 0 ? e!.states[i] : current(e?.states, s);
}

/** Where a character stands now; '' when offstage. Poirot stands in the last room he was called to (R2). */
export function characterArea(pub: PublicContent, s: GameState, id: string): string {
  if (id === 'poirot') return s.poirot;
  return current(pub.characters.find((c) => c.id === id)?.positions, s)?.area ?? '';
}

/** Poirot is in the cat's room: he can read, ask and show there (R1). */
export const poirotHere = (s: GameState): boolean => s.poirot === s.area;

/** The private scene waiting in the cat's room, heard or not yet: it plays once Poirot is away (R4). S4 never waits. */
export function sceneWaiting(pub: PublicContent, s: GameState): Scene | undefined {
  return pub.scenes.find((sc) => sc.area === s.area && !sc.withPoirot && !s.notebook.includes(sc.id) && evaluate(sc.needs, s));
}

/**
 * Why Poirot cannot answer the meow now, or undefined when he can (decision 15). `playing`: the client is playing an
 * event's steps (EV1's sounds, EV2 under the bed); the engine fires events at once, so only the client knows.
 */
export function poirotBusy(pub: PublicContent, s: GameState, playing = false): Busy | undefined {
  if (playing) return 'event';
  const area = pub.areas.find((a) => a.id === s.area);
  if (!holds(area?.needs, s) || !holds(area?.poirotNeeds, s)) return 'door';
  if (sceneWaiting(pub, s)) return 'scene';
  return undefined;
}

/** What the Hint button does now: the hint with Poirot here, the meow then the hint when he can come, else why the hint waits. */
export function hintPlan(pub: PublicContent, s: GameState, playing = false): Action[] | Busy {
  if (poirotHere(s) && !playing) return [{ type: 'hint' }];
  return poirotBusy(pub, s, playing) ?? [{ type: 'call' }, { type: 'hint' }];
}

/** The notebook id of a smell: `smell:evie:1` is the second of Evie's sniff texts (decision 9). */
export const smellId = (person: string, n: number) => `smell:${person}:${n}`;

/** The person and words of a smell id in the notebook, or undefined for any other id. */
export function smellEntry(pub: PublicContent, id: string): { person: string; text: string } | undefined {
  const [kind, person, n] = id.split(':');
  const text = kind === 'smell' ? pub.characters.find((c) => c.id === person)?.sniff?.[Number(n)]?.text : undefined;
  return text === undefined ? undefined : { person, text };
}

/**
 * A clue's glow (decision 10): bright until it is in the notebook and its current state is seen, and again when a new
 * state opens; off otherwise.
 */
export function glow(pub: PublicContent, s: GameState, item: string): 'bright' | 'off' {
  const e = pub.evidence.find((x) => x.id === item);
  if (!s.notebook.includes(item) || waitsForPoirot(pub, s).includes(item)) return 'bright'; // M1: E07 glows until Poirot sees it (PO3)
  if (!e) return 'off';
  const st = current(e.states, s);
  return !st || s.flags.includes(`${SEEN}${e.id}:${e.states.indexOf(st)}`) ? 'off' : 'bright';
}

/** The shows some line or beat reacts to (R1: DB7, DB4, LC6), each with the needs that react to it and what it adds. */
function reactions(pub: PublicContent): Map<string, { needs: Condition; adds: string[] }[]> {
  const out = new Map<string, { needs: Condition; adds: string[] }[]>();
  const walk = (c: Condition | undefined, r: { needs: Condition; adds: string[] }): void => {
    if (!c) return;
    if ('shown' in c) { const k = `${c.shown.item}>${c.shown.to}`; out.set(k, [...(out.get(k) ?? []), r]); }
    else if ('all' in c) c.all.forEach((x) => walk(x, r));
    else if ('any' in c) c.any.forEach((x) => walk(x, r));
  };
  for (const b of pub.beats) if (b.needs) walk(b.needs, { needs: b.needs, adds: [...(b.lines ?? []), ...(b.adds ?? [])] });
  for (const l of pub.lines) if (l.needs) walk(l.needs, { needs: l.needs, adds: [l.id] });
  return out;
}

/** Whether showing `item` to `to` now gets a real reaction: a beat or line waiting on it newly holds and adds something not yet heard (Gloria, 2026-12-18: no empty shows). */
function reacts(pub: PublicContent, s: GameState, item: string, to: string): boolean {
  const then = { ...s, shown: [...s.shown, { item, to }] };
  return (reactions(pub).get(`${item}>${to}`) ?? []).some((r) => !evaluate(r.needs, s) && evaluate(r.needs, then) && r.adds.some((id) => !s.notebook.includes(id)));
}

/** A found item has something new: its current state is not yet seen, and the cat saw an earlier one. */
export function reopened(e: Evidence, s: GameState): boolean {
  const seen = (n: number) => s.flags.includes(`${SEEN}${e.id}:${n}`);
  const st = current(e.states, s);
  return !!st && !seen(e.states.indexOf(st)) && e.states.some((_, n) => seen(n));
}

/** An item with something to see: not found yet, or found and open again on a later state (E07, E16, E35, E36). */
export function isNew(pub: PublicContent, s: GameState, item: string): boolean {
  const e = pub.evidence.find((x) => x.id === item);
  return !!e && (!s.notebook.includes(item) || reopened(e, s));
}

/** The opening auto beat fires on the first `apply`, not here, because newGame returns no events. */
export function newGame(pub: PublicContent, now: number, settings: GameState['settings'] = { sessionMinutes: 90 }): GameState {
  return {
    version: 2, act: 1, area: pub.intro.startArea, poirot: pub.intro.startArea, notebook: [], shown: [], flags: [VISITED + pub.intro.startArea],
    established: [], hintsUsed: [], actStartedAt: { 1: now }, settings, accusation: {},
  };
}

/**
 * Every action open now. Poirot asks, opens and shows only in the cat's room (R1); private scenes play only while he is
 * away (R4). coreOnly: what can move the story: travel, core items, lines and scenes, the shows a person reacts to, smells,
 * and the meow when he can come; no hint.
 */
export function actions(pub: PublicContent, s: GameState, opts: { coreOnly?: boolean } = {}): Action[] {
  const tierOk = (t: string) => !opts.coreOnly || t === 'core';
  const withPoirot = poirotHere(s);
  const here = new Set(pub.characters.filter((c) => c.id !== 'poirot' && characterArea(pub, s, c.id) === s.area).map((c) => c.id));
  const area = pub.areas.find((a) => a.id === s.area);
  const list: Action[] = [];
  for (const id of area?.connects ?? []) {
    if (holds(pub.areas.find((a) => a.id === id)?.needs, s)) list.push({ type: 'travel', area: id });
  }
  for (const e of pub.evidence) {
    if (e.area !== s.area || !tierOk(e.tier) || !holds(e.needs, s)) continue;
    // Gloria, 2026-12-18: a found item has no hotspot until it has something new: a later state than one the cat saw
    // (E07, E16, E35, E36). An item a beat put in the notebook (E15, E42) is found too.
    if (s.notebook.includes(e.id) && !reopened(e, s)) continue;
    for (const ability of e.ability) {
      if (ability !== 'poirot' || withPoirot) list.push({ type: 'use', item: e.id, ability });
    }
  }
  for (const l of pub.lines) {
    if (withPoirot && here.has(l.speaker) && tierOk(l.tier) && holds(l.needs, s)) list.push({ type: 'topic', speaker: l.speaker, line: l.id });
  }
  for (const sc of pub.scenes) {
    if (sc.area === s.area && (sc.withPoirot || !withPoirot) && tierOk(sc.tier) && evaluate(sc.needs, s)) list.push({ type: 'overhear', scene: sc.id });
  }
  for (const person of here) {
    if (current(pub.characters.find((c) => c.id === person)?.sniff, s)) list.push({ type: 'smell', person });
  }
  if (withPoirot) {
    for (const e of pub.evidence) {
      if (!s.notebook.includes(e.id)) continue;
      for (const to of here) if (reacts(pub, s, e.id, to)) list.push({ type: 'show', item: e.id, to });
    }
  } else if (!opts.coreOnly || !poirotBusy(pub, s)) list.push({ type: 'call' }); // a busy meow is still sent: it brings the refusal
  if (!opts.coreOnly) list.push({ type: 'hint' });
  return list;
}

/**
 * Items here that wait for Poirot while he is away, so the cat says why it needs him and meows: the two desks only he
 * opens, ready but not found; and a found item a beat lists in `waits` until that beat fires with him here (M1: the
 * despatch-case E07 until PO3, else act 1 stalls with nothing showing).
 */
export function waitsForPoirot(pub: PublicContent, s: GameState): string[] {
  if (poirotHere(s)) return [];
  const desks = pub.evidence.filter((e) => e.area === s.area && e.ability.includes('poirot') && holds(e.needs, s) && !s.notebook.includes(e.id)).map((e) => e.id);
  const withHim = { ...s, poirot: s.area };
  const beats = pub.beats.filter((b) => b.waits && !s.flags.includes(FIRED + b.id) && evaluate(b.needs, withHim)).flatMap((b) => b.waits!.filter((id) => {
    const e = pub.evidence.find((x) => x.id === id);
    return e?.area === s.area && s.notebook.includes(id) && !reopened(e, s);
  }));
  return [...desks, ...beats];
}

/** The line ids `speaker` answers now, in content order: the same topics `actions()` offers, heard ones included for replay. */
export function topicsFor(pub: PublicContent, s: GameState, speaker: string): string[] {
  return actions(pub, s, { coreOnly: true }).flatMap((a) => (a.type === 'topic' && a.speaker === speaker ? [a.line] : []));
}

/**
 * The "…" bubble (Gloria, 2026-12-18): the person here has a core topic open and not yet heard, or a show that adds
 * something new (round 9, D5: DB4, LC6), by the talk list's own gates, whether or not Poirot is in the room, so the
 * bubble tells the cat whom to bring him to. None once nothing new is left.
 */
export const hasNew = (pub: PublicContent, s: GameState, speaker: string): boolean =>
  actions(pub, { ...s, poirot: s.area }, { coreOnly: true }).some((a) =>
    (a.type === 'topic' && a.speaker === speaker && !s.notebook.includes(a.line)) || (a.type === 'show' && a.to === speaker));

/**
 * The lines to play after showing evidence to `speaker`, in order, each once: the lines of every auto beat the show
 * fired (even when already heard, so a repeated reaction is not silent), then lines the show newly unlocked.
 */
export function showReaction(pub: PublicContent, before: GameState, out: Outcome, speaker: string): string[] {
  // Only beats and lines that wait on something shown to this speaker; anything else the show set off (an act
  // opening and its beats, say) plays as the act card and events, not as this person's reaction.
  const fired = pub.beats.filter((b) => out.state.flags.includes(FIRED + b.id) && !before.flags.includes(FIRED + b.id) && showsTo(b.needs, speaker));
  const was = new Set(topicsFor(pub, before, speaker));
  const unlocked = topicsFor(pub, out.state, speaker).filter((id) => !was.has(id) && showsTo(pub.lines.find((l) => l.id === id)?.needs, speaker));
  return [...new Set([...fired.flatMap((b) => b.lines), ...unlocked])];
}

/** True when `c` holds once something is shown to `to` (a `shown` leaf outside any `not`). */
function showsTo(c: Condition | undefined, to: string): boolean {
  if (!c) return false;
  if ('shown' in c) return c.shown.to === to;
  if ('all' in c) return c.all.some((x) => showsTo(x, to));
  if ('any' in c) return c.any.some((x) => showsTo(x, to));
  return false;
}

export type HintLevel = 'soft' | 'firm' | 'reason';
/** A hint's levels in the order they play: soft, firm (points at a thing), then its reason when it has one. */
export const hintLevels = (h: Hint): HintLevel[] => (h.reason ? ['soft', 'firm', 'reason'] : ['soft', 'firm']);

/**
 * The first hint whose condition holds and has a level not yet heard, at that level (soft, firm, reason). Once every
 * open hint is heard in full, the first one repeats its last level. Null when nothing is stuck.
 */
export function nextHint(pub: PublicContent, s: GameState, _now: number): { id: string; level: HintLevel } | null {
  // `now` is unused: hints follow progress, not the clock (Global Constraints: no wall-clock timers).
  const open = byChain(pub, s, pub.hints.filter((x) => evaluate(x.when, s)));
  for (const h of open) {
    const level = hintLevels(h).find((l) => !s.hintsUsed.includes(`${h.id}:${l}`));
    if (level) return { id: h.id, level };
  }
  return open[0] ? { id: open[0].id, level: hintLevels(open[0]).at(-1)! } : null;
}

/** The share of a chain's items (every `found` its hints name) already in the notebook: how near that chain is to done. */
export function chainDone(pub: PublicContent, s: GameState, chain: string): number {
  const ids = new Set<string>();
  const walk = (c: Condition): void => {
    if ('found' in c) ids.add(c.found);
    else if ('all' in c) c.all.forEach(walk);
    else if ('any' in c) c.any.forEach(walk);
    else if ('not' in c) walk(c.not);
  };
  pub.hints.filter((h) => h.chain === chain).forEach((h) => walk(h.when));
  return ids.size ? [...ids].filter((id) => s.notebook.includes(id)).length / ids.size : 0;
}

/** Hint priority 3: the chain hints keep their places among the others, but the chain nearest done comes first (a stable sort). */
function byChain(pub: PublicContent, s: GameState, hints: Hint[]): Hint[] {
  const done = new Map(hints.flatMap((h) => (h.chain ? [[h.chain, chainDone(pub, s, h.chain)] as const] : [])));
  const chains = hints.filter((h) => h.chain).sort((a, b) => done.get(b.chain!)! - done.get(a.chain!)!);
  let k = 0;
  return hints.map((h) => (h.chain ? chains[k++] : h));
}

/** True when the hint heard between `before` and `after` has a clearer level left: "Ask again for a clearer one" plays it. */
export function clearerLeft(pub: PublicContent, before: GameState, after: GameState): boolean {
  const [was, next] = [nextHint(pub, before, 0), nextHint(pub, after, 0)];
  return !!was && next?.id === was.id && next.level !== was.level;
}

/** The areas to travel through, in order, from the cat's area to `to`, through open areas only; [] when already there. */
export function route(pub: PublicContent, s: GameState, to: string): string[] {
  const prev = new Map([[s.area, '']]);
  for (const at of prev.keys()) { // a Map visits keys added during the loop: a breadth-first search
    for (const id of pub.areas.find((a) => a.id === at)?.connects ?? []) {
      if (!prev.has(id) && holds(pub.areas.find((a) => a.id === id)?.needs, s)) prev.set(id, at);
    }
  }
  const path: string[] = [];
  for (let at = to; prev.has(at) && at !== s.area; at = prev.get(at)!) path.unshift(at);
  return path;
}

/** The event still calling the cat: its flag is set (the beat of the same id) and its `done` does not hold yet. */
export function waiting(pub: PublicContent, s: GameState): GameEvent | undefined {
  return Object.entries(pub.events).find(([id, ev]) => ev.call && s.flags.includes(id) && !evaluate(ev.call.done, s))?.[1];
}

/** The event whose call a move answered: one was waiting before, and the cat is now in its area. Its steps play then. */
export function callAnswered(pub: PublicContent, before: GameState, after: GameState): GameEvent | undefined {
  const ev = waiting(pub, before);
  return ev && after.area === ev.area ? ev : undefined;
}

/** Whether the waiting call's sound is due at `now`, given when it last went out. Nothing once the night is over. */
export function creakDue(pub: PublicContent, s: GameState, now: number, last: number): boolean {
  return !s.accusation.ending && !!waiting(pub, s) && now - last >= CALL_REPEAT_MS;
}

/** A route id as a condition: a flag names an item's state (`seen:E07:2`, `E35:planted`), anything else is a notebook id. */
export const routeLeaf = (id: string): Condition => (id.includes(':') ? { flag: id } : { found: id });

/** The Solve questions whose routes are not all there yet, in Solve's order; [] once each has a route for every conclusion. */
export function caseWeak(pub: PublicContent, s: GameState): CasePart[] {
  const parts = pub.acts.find((a) => a.solve)?.solve?.parts;
  return !parts ? [] : (['who', 'how', 'why'] as const).filter((p) => !evaluate(parts[p], s));
}

/** Solve may open now (D3, the simpler gate): the last act's `solve.needs`, act 4 and the torn letter E17. */
export function solveDue(pub: PublicContent, s: GameState): boolean {
  const gate = pub.acts.find((a) => a.solve)?.solve;
  return !!gate && evaluate(gate.needs, s) && !caseWeak(pub, s).length;
}

/** Solve is open: set by `apply` a step after it is due at the earliest, never with the act 4 creak (D3). */
export const solveOpen = (s: GameState): boolean => s.flags.includes(SOLVE_READY);

/** What Poirot says when Solve is pressed before it opens (D3, the simpler gate): PO9-wait. Undefined once Solve is open. */
export function missingLink(_pub: PublicContent, s: GameState): string | undefined {
  return solveOpen(s) ? undefined : 'PO9-wait';
}

/** Pure: the caller's state is never changed. The server checks `a` is in `actions()` first. */
export function apply(pub: PublicContent, prev: GameState, a: Action, now: number): Outcome {
  const s: GameState = structuredClone(prev);
  const added: string[] = [];
  const events: string[] = [];
  const note = (id: string) => { if (!s.notebook.includes(id)) { s.notebook.push(id); added.push(id); } };
  const flag = (f: string) => { if (!s.flags.includes(f)) s.flags.push(f); };
  const openNext = () => {
    const act = pub.acts.find((x) => x.n === s.act + 1)!;
    s.act = act.n; s.actStartedAt[act.n] = now;
    events.push(`act:${act.n}`, ...act.events);
  };
  const read = (e: Evidence) => {
    const st = current(e.states, s);
    note(e.id);
    [...(e.setsFlags ?? []), ...(st?.setsFlags ?? [])].forEach(flag);
  };

  if (a.type === 'call') {
    const busy = !poirotHere(s) && poirotBusy(pub, s);
    if (busy) return { state: s, added, events, refused: busy };
    s.poirot = s.area; // already here: nothing changes
  } else if (a.type === 'travel') { s.area = a.area; flag(VISITED + a.area); }
  else if (a.type === 'use') {
    const e = pub.evidence.find((x) => x.id === a.item)!;
    const st = current(e.states, s);
    if (st) flag(`${SEEN}${e.id}:${e.states.indexOf(st)}`);
    read(e); // "the cat reads" (Gloria, 2026-12-18 06:51): a document counts at the cat's find, with or without Poirot
  } else if (a.type === 'smell') {
    const sniff = pub.characters.find((c) => c.id === a.person)?.sniff ?? [];
    const n = sniff.findLastIndex((x) => holds(x.when, s));
    if (n >= 0) note(smellId(a.person, n));
  } else if (a.type === 'topic') {
    note(a.line);
    pub.lines.find((l) => l.id === a.line)?.setsFlags?.forEach(flag);
  } else if (a.type === 'show') {
    if (!evaluate({ shown: { item: a.item, to: a.to } }, s)) s.shown.push({ item: a.item, to: a.to });
  } else if (a.type === 'overhear') note(a.scene);
  else if (a.type === 'hint') {
    // Each hint level is recorded once ("bedroom:soft"), so the next request plays the next level.
    const h = nextHint(pub, s, now);
    if (h && !s.hintsUsed.includes(`${h.id}:${h.level}`)) s.hintsUsed.push(`${h.id}:${h.level}`);
  }

  // Open acts and fire auto beats (each once) until nothing more changes.
  for (let changed = true; changed;) {
    changed = false;
    const next = pub.acts.find((x) => x.n === s.act + 1);
    if (next && evaluate(next.opensWhen, s)) { openNext(); changed = true; }
    for (const b of pub.beats) {
      if (s.flags.includes(FIRED + b.id) || !evaluate(b.needs, s)) continue;
      flag(FIRED + b.id);
      b.lines.forEach(note);
      b.adds?.forEach(note);
      b.setsFlags?.forEach(flag);
      if (b.event) events.push(b.event);
      changed = true;
    }
  }
  // R4, R5: Poirot leaves for the hall when an act opens an event in his room, or whenever a private scene now waits
  // where he stands (S5 in the kitchen when EV1 fires; S2 in the library when the cat finds E05 upstairs), so the scene
  // plays as the cat comes back alone.
  // D2 (2026-12-18): never in the middle of a conversation. After a topic or a show he stays until the cat's next
  // action (the talk is over then), and the scene check runs again; a scene still waiting sends him out then.
  const there = { ...s, area: s.poirot };
  const actEvent = s.act !== prev.act && pub.acts.find((x) => x.n === s.act)!.events.some((id) => pub.events[id]?.area === s.poirot);
  const talking = a.type === 'topic' || a.type === 'show';
  if (s.poirot !== HALL && (actEvent || (!talking && sceneWaiting(pub, there)))) {
    s.poirot = HALL;
  }
  // D3: Solve opens, and the `ready` event brings Poirot's notice, once it is due; never in the step of a calling event
  // (the act 4 creak), so the notice waits for the next action at least.
  if (!solveOpen(s) && solveDue(pub, s) && !events.some((id) => pub.events[id]?.call)) {
    flag(SOLVE_READY);
    events.push('ready');
  }
  return { state: s, added, events };
}

/** A condition in words, for the paper cards: "after John talks about "Who has the keys to her rooms?"". */
export function describe(c: Condition, pub: PublicContent, flagWords: Record<string, string> = {}): string {
  const name = (id: string) => pub.characters.find((x) => x.id === id)?.name ?? id;
  const area = (id: string) => pub.areas.find((x) => x.id === id)?.name ?? id;
  if ('found' in c) {
    const smell = smellEntry(pub, c.found);
    if (smell) return `after smelling ${name(smell.person)}`;
    const e = pub.evidence.find((x) => x.id === c.found);
    if (e) return `after finding "${e.name}"`;
    const l = pub.lines.find((x) => x.id === c.found);
    if (l) return `after ${name(l.speaker)} talks about "${l.topic}"`;
    const sc = pub.scenes.find((x) => x.id === c.found);
    if (sc) return `after overhearing scene ${sc.id} in ${area(sc.area)}`;
    return `after ${c.found}`;
  }
  if ('shown' in c) return `after showing "${pub.evidence.find((x) => x.id === c.shown.item)?.name ?? c.shown.item}" to ${name(c.shown.to)}`;
  if ('flag' in c) return flagWords[c.flag] ?? `after ${c.flag}`; // flagWords: plain wording for flags that must not show their name
  if ('act' in c) return `from act ${c.act}`;
  if ('visited' in c) return `after visiting ${area(c.visited)}`;
  if ('here' in c) return `in ${area(c.here)}`;
  if ('poirot' in c) return `with Poirot in ${area(c.poirot)}`;
  if ('all' in c) {
    if (!c.all.length) return 'always';
    // all(a, not b, not c) reads as "a unless b or c"
    const yes = c.all.filter((x) => !('not' in x)).map((x) => group(x, pub, flagWords));
    const no = c.all.flatMap((x) => ('not' in x ? [group(x.not, pub, flagWords)] : []));
    return [yes.join(' and '), no.length ? `unless ${no.join(' or ')}` : ''].filter(Boolean).join(' ');
  }
  if ('any' in c) return c.any.map((x) => group(x, pub, flagWords)).join(' or ');
  return `unless ${group(c.not, pub, flagWords)}`;
}

const group = (c: Condition, pub: PublicContent, fw: Record<string, string>) => ('all' in c || 'any' in c ? `(${describe(c, pub, fw)})` : describe(c, pub, fw));
