export type Tier = 'core' | 'extra';
export type Ability = 'inspect' | 'sniff' | 'jump' | 'squeeze' | 'paw' | 'knock' | 'listen' | 'poirot' | 'lick';
export type Condition =
  | { found: string }                      // id is in the notebook
  | { shown: { item: string; to: string } }
  | { flag: string }
  | { act: number }                        // current act >= n
  | { visited: string }                    // area id; travel records visits
  | { here: string }                       // area id; the cat's current area
  | { poirot: string }                     // area id; Poirot stands there (R2)
  | { all: Condition[] } | { any: Condition[] } | { not: Condition };

export interface Area { id: string; name: string; /** The door tag's short name (stage 5d); the plaque and the map keep `name`. */ tag: string;
  /** The tag on a door that never opens, saying why (A03: "Cynthia's room, bolted"). */ shutTag?: string; text: string; subtitle?: string; connects: string[]; needs?: Condition; poirotNeeds?: Condition } // needs: the area opens (act 2 opens A04 to A08)
export interface EvidenceState { when?: Condition; text: string; image?: string; smells?: string[]; setsFlags?: string[]; subtitles?: string[] } // last matching state wins; setsFlags: set when found in this state
export interface Evidence {
  id: string; name: string; area: string; tier: Tier; ability: Ability[];
  needs?: Condition; states: EvidenceState[]; related: string[];
  smells?: string[]; document?: 'alfred' | 'emily' | 'evie' | 'print';
  docText?: string;                         // the exact words on the document, copied from its text; required with `document`
  setsFlags?: string[];
  facts?: string[];                         // step 2.4: two or three short chips on the card, e.g. "12 doses", "Supplied 5 July"
}
export interface Line {                     // fixed character line, e.g. "DO5"
  id: string; speaker: string; topic: string; tier: Tier; text: string;
  question?: string;                        // Poirot's question before it, when the topic is a keyword (DB4 "cocoa"; Gloria, 2026-12-18)
  needs?: Condition;                        // e.g. shown evidence; code-owned reveal trigger
  setsFlags?: string[];
}
export interface SceneBeat { speaker?: string; text: string }   // no speaker: narration
/** label: the notebook name when naming the speakers would give the case away. */
/** R4: a private scene plays only while Poirot is away from its area; withPoirot: it plays with or without him (S4, a staged quarrel). */
export interface Scene { id: string; area: string; tier: Tier; needs: Condition; beats: SceneBeat[]; label?: string; withPoirot?: boolean }
// Auto beats play without a click, once, the first time `needs` holds after an action: PO3 (Poirot first enters A02),
// PO4, the EV1 arrival, the EV2 'Go up' errand, the opening move into John's drawer.
// waits: found items in the beat's room that wait for Poirot until it fires (E07 until PO3): they glow, and a click calls him.
export interface AutoBeat { id: string; needs: Condition; lines: string[]; setsFlags?: string[]; adds?: string[]; event?: string; waits?: string[] }
/**
 * A fact on a suspect profile (step 3.2): shown once `source` (an item, line or scene id) is in the notebook; 'intro': from
 * the start (R8). `also`: ids that must be held too, when the fact on this card links two sources (E.H. is Evie: E31 and MA6).
 */
export interface ProfileFact { text: string; source: string; also?: string[] }
/**
 * A person's profile in Who's who. An open question shows once one of its `raisedBy` ids is in the notebook (none: from
 * the start; no question uses that now), and fades once `answeredBy` is in the notebook.
 */
export interface Profile {
  relation: string;
  where?: ProfileFact[]; gain?: ProfileFact[]; known?: ProfileFact[];
  questions?: { text: string; raisedBy?: string[]; answeredBy?: string }[];
}
export interface Character { id: string; name: string; voice?: { name: string; style: string }; portrait?: string;
  positions: { when?: Condition; area: string }[];    // last matching entry wins; area '' is off the map. R7: `when` uses only acts and events
  sniff?: { when?: Condition; text: string }[];       // the cat's sniff of this person; last matching entry wins
  profile?: Profile }
/** stake: the act screen's one line on what is at stake now. An act opens only when its clues are found (no timers, R6). */
export interface Act { n: number; title: string; stake: string; /** act 2: the rooms it opens */ opens?: string; opensWhen: Condition; events: string[];
  /** The last act: Solve opens once `needs` holds and every part has a complete route (D3, 2026-12-18; built from routes.json). */
  solve?: { needs: Condition; parts: Record<CasePart, Condition> } }
/** The three questions of Solve. */
export type CasePart = 'who' | 'how' | 'why';
export interface Hint { id: string; when: Condition; soft: string; firm: string; reason?: string; chain?: string } // reason: step 4.3, plays after firm; chain: the knowledge chain it leads along (hint priority 3)
// An act event, staged as in case bible 4.3. A missing sound plays as its text only. With `call`, the event first
// calls the cat to `area` ("Someone is upstairs. [Go up]"), repeating its sound until `done` holds. The steps
// play when the cat arrives.
export interface EventStep { text: string; sound?: string }
export interface GameEvent {
  title: string; image?: string; area?: string; steps: EventStep[];
  call?: { text: string; prompt: string; button: string; sound?: string; done: Condition };
}

/**
 * version 2 (stage 8): `poirot` is Poirot's own place (R2). `area` is the cat's place.
 */
export interface GameState {
  version: 2; act: number; area: string; poirot: string; notebook: string[];
  shown: { item: string; to: string }[]; flags: string[];
  established: string[]; hintsUsed: string[]; actStartedAt: Record<number, number>;
  settings: { sessionMinutes: 60 | 90 | 120 };
  accusation: { who?: string[]; how?: string; why?: string; ending?: string };
}
export type Action =
  | { type: 'travel'; area: string }
  | { type: 'use'; item: string; ability: Ability }      // inspect or cat ability on an evidence item
  | { type: 'topic'; speaker: string; line: string }
  | { type: 'show'; item: string; to: string }   // Poirot shows a notebook item to a person (R1)
  | { type: 'overhear'; scene: string }
  | { type: 'call' }                              // the cat's meow: Poirot comes to its room unless he is busy (R2)
  | { type: 'smell'; person: string }             // the cat sniffs a person; the smell goes in the notebook (decision 9)
  | { type: 'hint' };
/** Why Poirot cannot come to a call: a private scene waits in the cat's room (R4), an event plays (R5), or he may not enter. */
export type Busy = 'scene' | 'event' | 'door';
export interface Outcome { state: GameState; added: string[]; events: string[]; refused?: Busy } // events: act cards, announcements

export type CueKind = 'speech' | 'cat' | 'sound' | 'title' | 'tip' | 'action';   // 'action': a stage direction, shown in round brackets, never voiced
export interface Cue {
  kind: CueKind;
  text: string;          // the words on screen. 'sound' text has no brackets; the player adds them.
  id?: string;           // voice file: voices/<id>.mp3 (speech only)
  speaker?: string;      // character id (speech only)
  image?: string;        // path under assets/
  clip?: string;         // path under assets/, MP4 without audio; `image` is its fallback
  motion?: 'push' | 'shake' | 'glow' | 'dim' | 'vignette'; // code motion on the still; 'glow' needs no image; 'dim': the light fades; 'vignette': a soft dark edge (the intro's replay)
  shot?: [number, number, number] | [number, number, number, number]; // the intro's camera: x, y in the still's own pixels, zoom (1 covers the page), and the move's ms
  label?: { text: string; x: number; y: number }; // the intro's name label, its bottom at x, y in the still's own pixels
  sound?: string;        // path under assets/
  seconds?: number;      // minimum hold
  wait?: boolean;        // stays until Enter or a click
}

// Content files, keyed by file name (without .json). Public may reach the browser; secret never.
export interface PublicContent {
  intro: { catName: string; titleCaption: string; startArea: string; wake: string; drawer: string; opening: string; howToPlay: string }; // '{cat}' stands for catName
  areas: Area[];
  evidence: Evidence[];
  lines: Line[];
  scenes: Scene[];
  beats: AutoBeat[];
  acts: Act[];
  hints: Hint[];
  characters: Character[];
  events: Record<string, GameEvent>;        // keyed by the event id in acts.json
  cues: Record<string, Cue[]>;
  timeline: TimelineEvent[];                // content/public/timeline.json, earliest first
}
/**
 * A Timeline row (docs/plan/timeline-events.md): `opens`, ids of which any one found or heard opens it ('intro': from the
 * start; an event flag such as 'EV1'). `says`: statements about it, each red once any id in `clash` is known.
 */
export interface TimelineEvent { when: string; what: string; opens: string[]; says?: { id: string; who: string; text: string; clash?: string[] }[] }
/**
 * A conclusion and its routes. A route id is a notebook id (`E14`), or a flag that names the item's state (`seen:E07:2`,
 * `E35:planted`), so an early state with nothing in it never counts (S17). `part`: the Solve question it answers.
 */
export interface RouteEntry { conclusion: string; part: CasePart; routes: string[][]; minIndependent: number }
export interface SecretContent {
  hidden: Record<string, string>;
  solution: { who: string[]; how: string; why: string; half: { how: string[]; why: string[] }; coreChain: string[]; actAnswers?: Record<string, string> };
  routes: { gates: string[]; conclusions: RouteEntry[] };
  endings: unknown;                                  // the reveal script; src/shared/reveal.ts reads it
  spoilers: string[];
  clues: Record<string, string[]>;                   // clue words; key: evidence id, line id, scene id, area id, 'intro' or an event id
}
