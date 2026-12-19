// The intro film's shots and drawings (Gloria directed them line by line, 18 Dec 2026; the HTML prototype
// /mnt/project-files/intro-html/scene1/). Coordinates are picture pixels on a 1920 by 1080 page.
import { has, url } from '../assets.ts';
import type { FilmSpec } from './film.ts';
import durations from './durations.json';
import people from './people.json';

export type Pose = [x: number, y: number, zoom: number];
export interface Beat { at: number; to?: Pose; ms?: number; draw?: string; ring?: string; pan?: string; from?: Pose; land?: Pose }
export interface Shot { plate: string; to?: Pose; push?: Pose; spot?: number[]; enter?: string; fx?: 'dim' | 'glow' | 'vignette'; beats?: Beat[] }

/*
 * The shots, by the line that starts them. A line with no entry keeps the shot before it, so the camera holds.
 *   plate: the picture. to: where the camera goes (x, y in picture pixels, zoom), in one move from rest to rest, then it holds.
 *   push: instead of holding, a slow move from `to` to here across all the lines of the shot. spot: the light on a person.
 *   beats: later moves inside the shot, each at `at` seconds into the shot: a slow glide (`ms`, default 4 s) from rest to rest, then a hold;
 *          `draw` fades in a dotted drawing there as the camera settles; `ring` rings a bell;
 *          `pan` turns the camera to another picture: this one glides to `to` while the other glides from `from` to `land`.
 *   fx: 'dim' (the light fades), 'glow' (a light goes by), 'vignette' (the replay's dark edges, until a shot without it).
 */
export const SHOTS: Record<string, Shot> = {
  'intro-0a':   {plate:'day',   to:[960,540,1.0], push:[960,520,1.06]},
  'intro-1a':   {plate:'front', to:[1270,553,6.0], spot:[1270,553,0.8,0.6]},
  'intro-1b-1': {plate:'front', to:[1196,537,4.6], spot:[1196,528,0.85]},
  'intro-1c':   {plate:'front', to:[1011,569,5.8], spot:[1011,569,0.85,1.0]},
  'intro-1d-1': {plate:'front', to:[1545,557,1.8], spot:[1545,530,2.0]},
  'intro-1e':   {plate:'day',   to:[292,555,2.4], spot:[292,560,1.9,1.1]},
  'intro-1f':   {plate:'day',   to:[435,480,2.3], spot:[435,465,1.3]},
  'intro-1g':   {plate:'front', to:[149,591,5.0], spot:[149,591,0.9,1.0]},
  'intro-1h':   {plate:'day',   to:[1387,555,1.2], spot:[1387,540,3.6,1.7]},
  'intro-1i':   {plate:'front', to:[1280,510,5.5], spot:[1280,503,0.6]},
  'intro-1j':   {plate:'front', to:[521,537,4.8], spot:[521,528,0.7]},
  'intro-1k':   {plate:'day',   to:[960,540,1.0]},
  // Scene 2: Evie comes out of the hospital door; out on the street, Dr Bauerstein.
  'intro-2b-1': {plate:'street', to:[540,760,2.0], spot:[560,767,1.6], enter:'evie'},
  'intro-2d':   {plate:'street', to:[1330,700,2.4], spot:[1330,697,1.3]},
  'intro-2e':   {plate:'street', to:[960,540,1.0]},
  // Scene 3: the evening.
  'intro-3a':   {plate:'intro-passage-dusk', to:[960,540,1.0], beats:[{at:0.8, to:[1530,682,3.0], draw:'cocoa'}]},
  'intro-3b':   {plate:'intro-drawing-room-dusk', to:[960,560,1.0], beats:[{at:0.1, to:[1050,600,2.8], ms:3200, draw:'coffee'}]},
  'intro-3c-1': {plate:'passage-door', to:[960,380,1.4], beats:[{at:0.1, to:[965,440,1.75], draw:'tonic'}]},
  'intro-3d':   {plate:'passage-door', fx:'dim'},
  // Scene 4: the night.
  'intro-4a':   {plate:'intro-passage-night', to:[960,560,1.0], push:[960,640,1.15]},
  'intro-4b':   {plate:'intro-passage-night', fx:'glow'},
  'intro-4d':   {plate:'A09', to:[960,540,1.0], push:[900,600,1.12]},
  // Scene 5: what the cat pieced together (the replay).
  'intro-5a':   {plate:'kitchen', to:[960,540,1.0], push:[965,450,1.6], fx:'vignette'},
  'intro-5b':   {plate:'kitchen', to:[965,450,1.6], fx:'vignette', beats:[{at:0.05, to:[969,412,2.6], ms:2000}, {at:1.6, ring:'bell'}]},
  'intro-5c':   {plate:'passage-door', to:[960,380,1.4], push:[960,340,1.6], fx:'vignette'},
  'intro-5d':   {plate:'break-in-last', to:[1080,450,1.15], fx:'vignette', beats:[{at:3.3, pan:'empty-bed', to:[1560,450,1.15], from:[420,560,1.15], land:[900,560,1.05], ms:2600}]},
  'intro-5e':   {plate:'bedside-table', to:[700,560,1.0], push:[560,560,1.35], fx:'vignette'},
  'intro-5g':   {plate:'hall-clock', to:[1000,450,1.0], push:[1150,380,1.3], fx:'vignette'},
  // Scene 6: the doctor.
  'intro-6a':   {plate:'doctor-bag', to:[960,540,1.0], push:[900,650,1.25], fx:'vignette'},
  'intro-6b':   {plate:'keys', to:[960,540,1.0], push:[1350,640,1.4], fx:'vignette'},
  'intro-6d':   {plate:'A09', to:[960,540,1.0], push:[960,560,1.06]},
  // Scene 7: the doorbell.
  'intro-7a':   {plate:'poirot-arrives-last', to:[960,560,1.0], push:[975,640,1.9]},
};

/* The close picture of the house front is an exact enlargement of part of the day picture: day = K * front + (X, Y).
 * So scene 1 is one picture: the close one is laid inside the wide one, and the camera glides from anyone to anyone. */
export const INSET = { name: 'front', into: 'day', K: 0.29168, X: 589.97, Y: 299.96 };
for (const shot of Object.values(SHOTS)) {
  if (shot.plate !== INSET.name) continue;
  const pt = (v: number[]) => [v[0] * INSET.K + INSET.X, v[1] * INSET.K + INSET.Y];
  shot.plate = INSET.into;
  if (shot.to) shot.to = [...pt(shot.to), shot.to[2] / INSET.K] as Pose;
  if (shot.push) shot.push = [...pt(shot.push), shot.push[2] / INSET.K] as Pose;
  if (shot.spot) shot.spot = [...pt(shot.spot), shot.spot[2] * INSET.K, ...shot.spot.slice(3)];
}

/** Each picture's file under assets/: the house and street pictures without people (the people are laid on them), the rest the film's stills. */
const OWN: Record<string, string> = {
  day: 'images/intro/day-empty.png', front: 'images/intro/front-empty.png', street: 'images/intro/street-empty.png',
  kitchen: 'images/intro/kitchen.png', A09: 'images/room/A09.png',
};
export const plateFile = (name: string): string => OWN[name] ?? `images/film/${name}.png`;
export const personFile = (who: string): string => `images/intro/p-${who}.png`;

/** People who walk in during their shot: hidden until then, then they step out of the door (picture px to the left). */
export const ENTER: Record<string, { dx: number; ms: number }> = { evie: { dx: -110, ms: 4000 } };

/** The music under the whole film: Erik Satie, Gymnopedie No. 1, played by Robin Alciatore (Musopen, public domain). */
export const MUSIC = { file: 'sounds/intro-satie.mp3', full: 0.55, under: 0.2 };
/** Seconds of music alone before the first words. */
export const LEAD: Record<string, number> = { 'intro-0a': 3 };

/* Drawings laid on a picture: dotted outlines that show where something should be. Picture px. */
const BELL = url('images/intro/p-bell.png');
export const DRAW: Record<string, Record<string, string>> = {
  'intro-passage-dusk': {cocoa: `<svg class="draw" data-draw="cocoa" viewBox="1440 628 180 48" style="left:1440px;top:628px;width:180px;height:48px">
    <g fill="none" stroke="#f1e8d4" stroke-width="1.2" stroke-dasharray="2.6 2" stroke-linecap="round" stroke-linejoin="round">
      <!-- the tray, with a handle at each end -->
      <path d="M1474 656 L1588 656 L1598 672 L1464 672 Z"/>
      <path d="M1468 660 q-9 0 -11 5 q2 5 7 5"/><path d="M1594 660 q9 0 11 5 q-2 5 -7 5"/>
      <!-- the brass spirit lamp: a squat round base, a neck, a crown burner, a side knob -->
      <path d="M1478 668 Q1476 657 1484 655 L1498 655 Q1506 657 1504 668 Z"/>
      <path d="M1487 655 L1487 650 L1495 650 L1495 655"/>
      <path d="M1485 650 L1486 644 L1488 647 L1491 643 L1494 647 L1496 644 L1497 650"/>
      <path d="M1479 657 L1474 653"/><circle cx="1473" cy="652" r="1.5"/>
      <!-- the deep white saucepan, a pouring lip, its short handle -->
      <path d="M1512 646 L1512 666 Q1527 670 1542 666 L1542 646"/>
      <ellipse cx="1527" cy="646" rx="15" ry="3.2"/><path d="M1511 646 L1508 649"/>
      <path d="M1542 648 L1548 646 L1564 638"/>
      <!-- the cup -->
      <path d="M1561 659 Q1562 668 1569 669 Q1576 668 1577 659"/><ellipse cx="1569" cy="659" rx="8" ry="1.8"/>
      <path d="M1577 661 q4 0 3.5 3 q-0.5 2.5 -4 2.5"/>
      <path class="steam" d="M1566 655 q-3 -4 0 -8 q3 -4 0 -8"/><path class="steam" d="M1573 655 q-3 -4 0 -8 q3 -4 0 -8"/>
    </g></svg>`},
  'intro-drawing-room-dusk': {coffee: `<svg class="draw" data-draw="coffee" viewBox="996 566 124 52" style="left:996px;top:566px;width:124px;height:52px">
    <g fill="none" stroke="#f1e8d4" stroke-width="1.1" stroke-dasharray="2 1.6" stroke-linecap="round" stroke-linejoin="round">
      <!-- the tall coffee pot: tapered body, pointed lid, long spout, loop handle -->
      <path d="M1014 612 L1018 586 L1032 586 L1036 612 Z"/>
      <path d="M1018 586 Q1020 578 1025 574 Q1030 578 1032 586"/><circle cx="1025" cy="572" r="1.4"/>
      <path d="M1016 604 Q1010 600 1008 590 L1003 582"/>
      <path d="M1032 589 Q1043 588 1042 597 Q1041 604 1035 607"/>
      <!-- the sugar bowl with its lid -->
      <path d="M1044 612 Q1043 603 1046 602 L1060 602 Q1063 603 1062 612 Z"/><path d="M1046 602 Q1053 597 1060 602"/><circle cx="1053" cy="597" r="1.1"/>
      <!-- two wide coffee cups on saucers -->
      <ellipse cx="1080" cy="612" rx="11" ry="2"/><path d="M1072 604 Q1073 610 1080 611 Q1087 610 1088 604"/><ellipse cx="1080" cy="604" rx="8" ry="1.5"/><path d="M1088 605 q4 0 3.5 2.5 q-0.5 2 -4 2"/>
      <ellipse cx="1106" cy="612" rx="11" ry="2"/><path d="M1098 604 Q1099 610 1106 611 Q1113 610 1114 604"/><ellipse cx="1106" cy="604" rx="8" ry="1.5"/><path d="M1114 605 q4 0 3.5 2.5 q-0.5 2 -4 2"/>
      <path class="steam" d="M1078 600 q-2.5 -3.5 0 -7 q2.5 -3.5 0 -7"/><path class="steam" d="M1104 600 q-2.5 -3.5 0 -7 q2.5 -3.5 0 -7"/>
    </g></svg>`},
  'passage-door': {tonic: `<svg class="draw" data-draw="tonic" viewBox="830 240 270 410" style="left:830px;top:240px;width:270px;height:410px">
    <g fill="none" stroke="#f1e8d4" stroke-width="1.8" stroke-dasharray="4 3" stroke-linecap="round" stroke-linejoin="round">
      <!-- Emily's bedside table: a square top with rounded corners, a deep apron, square legs, a low stretcher -->
      <path d="M868 372 L888 356 L1062 356 L1082 372"/>
      <path d="M864 372 L1086 372 Q1090 372 1090 377 L1090 380 Q1090 385 1085 385 L865 385 Q860 385 860 380 L860 377 Q860 372 864 372 Z"/>
      <path d="M874 385 L874 426 L1076 426 L1076 385"/><path d="M886 393 L1064 393 L1064 418 L886 418 Z"/>
      <path d="M874 426 L874 636 L890 636 L890 426 M1060 426 L1060 636 L1076 636 L1076 426"/>
      <path d="M900 426 L900 600 M1050 426 L1050 600"/>
      <path d="M890 588 L1060 588 M890 598 L1060 598"/>
      <!-- the tonic bottle: round shoulders, short neck, a lip, the cork, a big paper label -->
      <path d="M940 364 L940 312 Q940 296 958 292 L958 274 L972 274 L972 292 Q990 296 990 312 L990 364 Q965 369 940 364 Z"/>
      <path d="M955 274 L975 274 L975 268 L955 268 Z"/><path d="M957 268 L957 255 Q965 252 973 255 L973 268"/>
      <rect x="945" y="314" width="40" height="34" rx="2"/>
    </g></svg>`},
  kitchen: {bell: `<img class="bell" data-bell="bell" src="${BELL}" alt="" style="left:897.9px;top:430.6px;width:35.3px;height:36.7px">
    <svg class="draw" data-draw="bell-waves" viewBox="855 415 121 68" style="left:855px;top:415px;width:121px;height:68px">
    <g fill="none" stroke="#f1e8d4" stroke-width="1.6" stroke-dasharray="3.5 2.6" stroke-linecap="round">
      <path d="M891 434 Q884 449 891 464"/><path d="M881 426 Q870 449 881 472"/>
      <path d="M940 434 Q947 449 940 464"/><path d="M950 426 Q961 449 950 472"/>
    </g></svg>`},
};

/** The intro film (Opening.ts plays it). */
/**
 * The intro's parts (Gloria, 19 Dec 2026: "the intro is very long, we need stops like reveal"): before each part's first
 * line the film halts on its title with Continue. By line id; Opening turns them into places in the film.
 */
const t = (s: string): string => s; // marks an English key for the translation check (tools/strings.ts); the film translates it
export const INTRO_PARTS: Record<string, string> = {
  'intro-1a': t('The household'),
  'intro-2b-1': t('Two who are away'),
  'intro-2e': t('Every evening'),
  'intro-4a': t('That night'),
  'intro-5a': t('The morning after'),
  'intro-7a': t('A visitor'),
};

export const INTRO: FilmSpec = {
  shots: SHOTS, draw: DRAW, people, enter: ENTER, inset: INSET, lead: LEAD, music: MUSIC, durations, plateFile, personFile,
  voiceFile: (cue) => (cue.id ? `voices/${cue.id}.mp3` : undefined), exists: has, url,
};
