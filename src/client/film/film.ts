// The intro film as an HTML page laid over the game (Gloria, 18 Dec 2026: "keep it in HTML"). The pictures are
// page elements and a camera moved by hand each frame, so the browser draws them afresh at each frame's true size and a
// close-up stays sharp. One picture per shot, the people laid on the two house pictures and the street, dotted drawings,
// a bell that rings, Satie under it all. Each line's voice and pictures load a few lines ahead, so it starts at once.
// A click or tap, Space or an arrow key goes on to the next line; Skip (bottom right) or Enter ends the film.
import { getLanguage, t } from '../i18n.ts';
import { pooledAudio } from '../platform.ts';
import { getMusicOn, getWaitForMe } from '../prefs.ts';
import { SERIF, TITLE_SERIF } from '../ui/styles.ts';
import type { Cue } from '../../shared/content.ts';
import type { Beat, Pose, Shot } from './shots.ts';

export interface FilmLine { id: string; cue: Cue; speaker?: string }
type Box = [x: number, y: number, w: number, h: number];

/** What one film is made of: the intro's in shots.ts (INTRO), the reveal's in reveal.ts. */
export interface FilmSpec {
  shots: Record<string, Shot>;
  /** Dotted drawings (and the bell) laid on a picture, by picture name. */
  draw: Record<string, Record<string, string>>;
  /** Where each person stands on a picture, picture px: x, y, width, height. */
  people: Record<string, Record<string, number[]>>;
  /** People who walk in during their shot. */
  enter: Record<string, { dx: number; ms: number }>;
  /** A close picture laid exactly inside a wide one (day = K * front + (X, Y)). */
  inset?: { name: string; into: string; K: number; X: number; Y: number };
  /** Seconds of music alone before a line's words. */
  lead: Record<string, number>;
  music?: { file: string; full: number; under: number };
  /** A quiet sound under the whole film, looping (none in use now); Settings' Music switch covers it too. */
  ambience?: { file: string; volume: number };
  /** A stop before a line (by its place in the film): the film halts on that part's title with a Continue button until the player goes on. */
  stops?: Record<number, string>;
  /** Each voice's length in seconds at normal speed, by line id: the shots are timed by them. */
  durations: Record<string, number>;
  plateFile(name: string): string;
  personFile(who: string): string;
  /** A "card" picture (`card:<file>`): a thing shown large over this picture, darkened. */
  cardBack?: string;
  voiceFile(cue: Cue): string | undefined;
  exists(file: string): boolean;
  /** Where a file is served from. */
  url(file: string): string;
}

const RATE = 1.2, GAP = 0.3, FADE = 800, GLOW = { from: [1700, 820], to: [260, 800], ms: 7000 };
/** How many lines ahead the voices and pictures load. */
const AHEAD = 4;
/** A picture or voice that has not arrived by then is left out, so the film never stalls. */
const LATE_MS = 6000;
const RHO = 1.15;

/** A line's id as the shots name it: `intro/intro-1a` is `intro-1a`. */
export const lineId = (cue: Cue): string => (cue.id ?? '').split('/').pop() ?? '';

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
function place([x, y, z]: Pose): string {
  z = Math.max(1, z);
  x = clamp(x, 960 / z, 1920 - 960 / z); y = clamp(y, 540 / z, 1080 - 540 / z);
  return `translate(${960 - x * z}px,${540 - y * z}px) scale(${z})`;
}
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const easeSlow = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;
type Path = (t: number) => Pose;
/** One move from rest to rest; a long pan at a close zoom pulls back half-way. */
function movePose(a: Pose, b: Pose, curve = ease): Path {
  const far = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.min(a[2], b[2]);
  const dip = far > 500 ? Math.max(1, Math.min(a[2], b[2]) * Math.min(1, 900 / far)) / Math.min(a[2], b[2]) : 1;
  return (t) => {
    const e = curve(t), d = 1 - (1 - dip) * Math.sin(Math.PI * e);
    return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, a[2] * (b[2] / a[2]) ** e * d];
  };
}
/** The smooth zoom-and-pan path (van Wijk and Nuij, as in d3's interpolateZoom). */
function zoomPath(a: Pose, b: Pose): { S: number; at: Path } {
  const [x0, y0, w0] = [a[0], a[1], 1920 / a[2]], [x1, y1, w1] = [b[0], b[1], 1920 / b[2]];
  const dx = x1 - x0, dy = y1 - y0, d2 = dx * dx + dy * dy, r2 = RHO * RHO, r4 = r2 * r2;
  if (d2 < 1e-6) { const S = Math.log(w1 / w0) / RHO; return { S: Math.abs(S), at: (t) => [x0, y0, 1920 / (w0 * Math.exp(RHO * t * S))] }; }
  const d1 = Math.sqrt(d2), b0 = (w1 * w1 - w0 * w0 + r4 * d2) / (2 * w0 * r2 * d1), b1 = (w1 * w1 - w0 * w0 - r4 * d2) / (2 * w1 * r2 * d1);
  const q0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), q1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1), S = (q1 - q0) / RHO;
  return { S, at: (t) => {
    const s = t * S, u = w0 / (r2 * d1) * (Math.cosh(q0) * Math.tanh(RHO * s + q0) - Math.sinh(q0));
    return [x0 + u * dx, y0 + u * dy, 1920 / (w0 * Math.cosh(q0) / Math.cosh(RHO * s + q0))];
  } };
}
const glidePose = (a: Pose, b: Pose): Path => { const p = zoomPath(a, b); return (t) => p.at(easeSlow(t)); };
const glideSecs = (a: Pose, b: Pose) => Math.min(4.6, Math.max(2.6, 1.4 + zoomPath(a, b).S * 0.9));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const timeout = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<void>((ok) => setTimeout(ok, ms))]);

const CSS = `
#film{position:fixed;inset:0;z-index:4;background:#000;overflow:hidden;cursor:pointer;opacity:0;transition:opacity .4s;touch-action:none;overscroll-behavior:none;user-select:none;-webkit-user-select:none}
#film.on{opacity:1}
#film .stage{position:absolute;left:50%;top:50%;width:1920px;height:1080px;transform-origin:0 0;overflow:hidden}
#film .plate{position:absolute;inset:0;opacity:0;transform-origin:0 0}
#film .plate img.bg,#film .inset img.bg{position:absolute;left:0;top:0;width:1920px;height:1080px;display:block}
#film .person{position:absolute;display:block}
#film .plate img.back{filter:blur(7px) brightness(.32) saturate(.8);transform:scale(1.04)}
#film .plate img.card{position:absolute;left:50%;top:47%;max-width:1480px;max-height:820px;transform:translate(-50%,-50%);box-shadow:0 18px 50px rgba(0,0,0,.6),0 0 0 1px rgba(216,184,120,.35)}
#film .shadow{position:absolute;border-radius:50%;background:radial-gradient(closest-side,rgba(30,24,14,.38),rgba(30,24,14,0))}
#film .inset{position:absolute;width:1920px;height:1080px;transform-origin:0 0;-webkit-mask-image:linear-gradient(90deg,transparent,#000 3%,#000 97%,transparent),linear-gradient(transparent,#000 3%,#000 97%,transparent);-webkit-mask-composite:source-in;mask-image:linear-gradient(90deg,transparent,#000 3%,#000 97%,transparent),linear-gradient(transparent,#000 3%,#000 97%,transparent);mask-composite:intersect}
#film .spot{position:absolute;left:0;top:0;width:3840px;height:2160px;margin:-1080px 0 0 -1920px;transform-origin:50% 50%;opacity:0;pointer-events:none;background:radial-gradient(circle at 50% 50%,rgba(14,10,6,0) 0,rgba(14,10,6,0) 50px,rgba(14,10,6,.5) 98px,rgba(14,10,6,.56) 100%)}
#film .veil{position:absolute;inset:0;pointer-events:none;opacity:0}
#film .vig{background:radial-gradient(ellipse at 50% 50%,rgba(10,8,6,0) 30%,rgba(10,8,6,.3) 62%,rgba(10,8,6,.88) 100%)}
#film .dark{background:#000}
#film .glow{position:absolute;left:0;top:0;width:820px;height:820px;margin:-410px 0 0 -410px;border-radius:50%;mix-blend-mode:screen;opacity:0;pointer-events:none;background:radial-gradient(closest-side,rgba(255,214,150,.55),rgba(255,180,100,.3) 25%,rgba(255,150,70,.1) 60%,rgba(255,140,60,0))}
#film .draw{position:absolute;opacity:0;pointer-events:none;overflow:visible;filter:drop-shadow(0 0 1.5px rgba(255,236,200,.8))}
#film .bell{position:absolute;transform-origin:50% 4%}
#film .draw .steam{animation:film-steam 3.2s ease-in-out infinite alternate}
#film .draw .steam+.steam{animation-delay:-1.6s}
@keyframes film-steam{from{opacity:.25;transform:translateY(1px)}to{opacity:1;transform:translateY(-2px)}}
#film .words{position:absolute;inset:0;pointer-events:none;--k:1}
#film .sub{position:absolute;left:50%;bottom:calc(max(18px,44px*var(--k)) + env(safe-area-inset-bottom));transform:translateX(-50%);width:min(92vw,max(560px,1100px*var(--k)));box-sizing:border-box;padding:calc(max(8px,16px*var(--k))) calc(max(14px,36px*var(--k)));background:rgba(16,12,9,.62);text-align:center;opacity:0;transition:opacity .35s}
#film .sub b{display:block;font:600 max(13px,calc(21px*var(--k)))/1.2 ${SERIF};color:#d8b878;margin-bottom:.3em}
#film .sub span,#film .measure{display:block;font:400 max(16px,calc(31px*var(--k)))/1.42 ${SERIF};color:#f3ead6}
#film .measure{position:absolute;visibility:hidden;left:0;top:0}
#film .title{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);max-width:min(90vw,1300px*var(--k));box-sizing:border-box;padding:calc(max(12px,26px*var(--k))) calc(max(18px,46px*var(--k)));background:rgba(16,12,9,.55);font:500 max(24px,calc(52px*var(--k)))/1.2 ${TITLE_SERIF};color:#f1e8d4;text-align:center;opacity:0;transition:opacity .8s}
#film .skip{position:absolute;right:calc(max(20px,40px*var(--k)) + env(safe-area-inset-right));bottom:calc(max(18px,40px*var(--k)) + env(safe-area-inset-bottom));min-width:44px;min-height:44px;padding:6px 10px;border:0;background:none;color:#cfc3a6;font:400 max(16px,calc(18px*var(--k))) ${SERIF};text-shadow:0 1px 3px rgba(0,0,0,.7);cursor:pointer;pointer-events:auto}
#film .skip:hover,#film .skip:focus-visible{color:#f1e8d4}
#film .go{position:absolute;left:50%;top:calc(50% + max(60px,120px*var(--k)));transform:translateX(-50%);min-width:44px;min-height:44px;padding:calc(max(8px,12px*var(--k))) calc(max(22px,40px*var(--k)));border:1.5px solid #b8924a;background:rgba(74,36,25,.92);color:#f1e8d4;font:500 max(17px,calc(24px*var(--k))) ${SERIF};cursor:pointer;pointer-events:auto;opacity:0;visibility:hidden;transition:opacity .6s}
#film .go.on{opacity:1;visibility:visible}
#film .ends{position:absolute;left:50%;top:calc(50% + max(60px,120px*var(--k)));transform:translateX(-50%);display:flex;gap:max(12px,calc(20px*var(--k)));opacity:0;visibility:hidden;transition:opacity .6s;pointer-events:auto}
#film .ends.on{opacity:1;visibility:visible}
#film .ends .go{position:static;transform:none;opacity:1;visibility:visible;white-space:nowrap}
#film .ends .go.second{background:rgba(16,12,9,.75)}
#film .go:hover,#film .go:focus-visible{background:#6b1f2a}
#film .go:focus-visible{outline:2px solid #b8924a;outline-offset:3px}
#film .skip:focus-visible{outline:2px solid #b8924a;outline-offset:2px}
@media (prefers-reduced-motion:reduce){#film .sub,#film .title{transition:none}}
`;

/** One line's voice, ready to play: its file fetched, so the shared audio element starts it at once. */
interface Loaded { voice?: string }

export class HtmlFilm {
  /** The line on the page (the e2e scripts read it), and its place in the film. */
  cue?: Cue;
  index = -1;
  private root: HTMLDivElement;
  private stage: HTMLDivElement;
  private sub: HTMLDivElement;
  private title: HTMLDivElement;
  private measure: HTMLDivElement;
  private vig: HTMLDivElement;
  private dark: HTMLDivElement;
  private plates: Record<string, HTMLDivElement> = {};
  private ready: Record<string, Promise<void>> = {};
  private loads: Promise<Loaded>[] = [];
  private cam: Record<string, Pose> = {};
  private rigs: Record<string, { pose: Path; ms: number; t: number }> = {};
  private onPlate: string | null = null;
  private vignette = false;
  private paused = false;
  private closed = false;
  /** The film reached its last line (not Skip): its end choice may still show. */
  private finishedOk = false;
  private wake?: () => void; // ends the line on the page at once (a tap)
  private voiceEl?: HTMLAudioElement;
  private music?: HTMLAudioElement;
  private ambience?: HTMLAudioElement;
  private go!: HTMLButtonElement;
  private musicFade = 0;
  private frame = 0;
  private last = performance.now();
  private finish!: (end: 'done' | 'closed') => void;
  private off: (() => void)[] = [];

  private lines: FilmLine[];
  /** Called as each line starts (the intro saves its place, so a reload goes on from that part). */
  onLine?: (i: number) => void;
  /** The last line that shows each picture: after it, the picture lets go of its files (an iPhone reloads a page that holds too much). */
  private lastUse: Record<string, number> = {};

  private spec: FilmSpec;

  constructor(lines: FilmLine[], spec: FilmSpec) {
    this.lines = lines;
    this.spec = spec;
    if (!document.getElementById('film-css')) document.head.insertAdjacentHTML('beforeend', `<style id="film-css">${CSS}</style>`);
    const root = this.root = document.createElement('div');
    root.id = 'film';
    root.lang = getLanguage();
    root.innerHTML = `<div class="stage"><div class="plates"></div><div class="veil vig"></div><div class="veil dark"></div></div>
      <div class="words"><div class="title"></div><div class="sub" aria-live="polite"><b></b><span></span></div><div class="measure"></div>
      <button class="go" type="button"></button><div class="ends"></div><button class="skip" type="button"></button></div>`;
    const $ = <T extends Element>(s: string) => root.querySelector(s) as T;
    this.stage = $('.stage'); this.sub = $('.sub'); this.title = $('.title'); this.measure = $('.measure');
    this.vig = $('.vig'); this.dark = $('.dark');
    const skip = $<HTMLButtonElement>('.skip');
    skip.textContent = t('Skip');
    skip.addEventListener('click', (e) => { e.stopPropagation(); this.close(); });
    this.go = $<HTMLButtonElement>('.go');
    this.go.textContent = t('Continue');
    this.go.addEventListener('click', (e) => { e.stopPropagation(); this.next(); });
    root.addEventListener('click', () => this.next());
    const keys = (e: KeyboardEvent) => {
      if (this.closed || e.repeat) return;
      if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); this.close(); }
      else if (['Space', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.code)) { e.preventDefault(); this.next(); }
    };
    addEventListener('keydown', keys, true);
    const hidden = () => this.setPaused(document.hidden);
    document.addEventListener('visibilitychange', hidden);
    const fit = () => this.fit();
    addEventListener('resize', fit);
    this.off.push(() => removeEventListener('keydown', keys, true), () => document.removeEventListener('visibilitychange', hidden), () => removeEventListener('resize', fit));
    // The pictures, made now but fetched only a few lines ahead.
    for (const n of new Set(Object.values(spec.shots).flatMap((s) => [s.plate, ...(s.beats ?? []).map((b) => b.pan).filter((p): p is string => !!p)]))) this.plates[n] = this.plate(n);
    lines.forEach((_, j) => { const sh = this.shotOf(j); for (const n of [sh.plate, ...(sh.beats ?? []).map((b) => b.pan).filter((p): p is string => !!p)]) this.lastUse[n] = j; });
    for (const el of Object.values(this.plates)) el.style.display = 'none'; // shown when their shot comes
    const INSET = spec.inset;
    if (INSET) {
      const inset = this.plate(INSET.name), host = this.plates[INSET.into];
      inset.querySelector('.spot')?.remove();
      inset.className = 'inset';
      Object.assign(inset.style, { left: `${INSET.X}px`, top: `${INSET.Y}px`, transform: `scale(${INSET.K})` });
      host.insertBefore(inset, host.querySelector('.spot'));
    }
    document.body.append(root);
    this.fit();
    requestAnimationFrame(() => root.classList.add('on'));
    const tick = (now: number) => {
      const dt = Math.min(100, now - this.last); this.last = now;
      for (const [name, r] of Object.entries(this.rigs)) {
        if (r.t >= r.ms) continue;
        if (!this.paused) r.t += dt;
        this.plates[name].style.transform = place(r.pose(Math.min(1, r.t / r.ms)));
      }
      if (!this.closed) this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  /** Cover the window with the 1920 by 1080 page; the words and Skip sit on the window itself, so a phone never cuts them. */
  private fit(): void {
    const k = Math.max(innerWidth / 1920, innerHeight / 1080);
    this.stage.style.transform = `scale(${k}) translate(-50%,-50%)`;
    (this.root.querySelector('.words') as HTMLElement).style.setProperty('--k', String(Math.min(innerWidth / 1920, innerHeight / 1080)));
  }

  /** A picture, with its people and drawings; its files load when `fetchPlate` asks. */
  private plate(name: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'plate';
    const { url } = this.spec;
    const bg = new Image();
    bg.className = 'bg'; bg.alt = ''; bg.decoding = 'async';
    if (name.startsWith('card:')) {
      // A thing shown large: the room behind it darkened and soft, the picture whole in the middle, with a shadow.
      bg.dataset.src = url(this.spec.plateFile(this.spec.cardBack ?? '')); bg.classList.add('back');
      const card = new Image();
      card.className = 'card'; card.alt = ''; card.decoding = 'async'; card.dataset.src = url(name.slice(5));
      el.append(bg, card);
    } else {
      bg.dataset.src = url(this.spec.plateFile(name));
      el.append(bg);
    }
    for (const svg of Object.values(this.spec.draw[name] ?? {})) el.insertAdjacentHTML('beforeend', svg);
    const placed = this.spec.people[name] as unknown as Record<string, Box> | undefined;
    if (placed) {
      for (const [who, [x, y, w, h]] of Object.entries(placed).sort((a, b) => a[1][1] + a[1][3] - b[1][1] - b[1][3])) {
        const sh = document.createElement('div');
        sh.className = 'shadow';
        Object.assign(sh.style, { left: `${x + w * 0.05}px`, top: `${y + h * 0.955}px`, width: `${w * 0.9}px`, height: `${Math.max(4, h * 0.09)}px` });
        const img = new Image();
        img.className = 'person'; img.alt = ''; img.decoding = 'async'; img.dataset.src = url(this.spec.personFile(who));
        img.dataset.who = who; sh.dataset.who = who;
        Object.assign(img.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
        el.append(sh, img);
      }
      const spot = document.createElement('div');
      spot.className = 'spot';
      el.append(spot);
    }
    (this.root.querySelector('.plates') as HTMLElement).append(el);
    return el;
  }

  private show(name: string): void { this.plates[name].style.display = ''; }

  /**
   * After a cut has faded: every picture not on screen leaves the page's layers (display none), and one the film will
   * not show again lets go of its files. Ten full pictures at a 6x zoom were enough to make an iPhone reload the page.
   */
  private sweep(keep: string[]): void {
    setTimeout(() => {
      if (this.closed) return;
      for (const [name, el] of Object.entries(this.plates)) {
        if (name === this.onPlate || keep.includes(name) || el.style.display === 'none') continue;
        el.style.display = 'none';
        if ((this.lastUse[name] ?? -1) >= this.index) continue;
        el.querySelectorAll<HTMLImageElement>('img[src]').forEach((img) => { img.dataset.src = img.src; img.removeAttribute('src'); });
        delete this.ready[name];
      }
    }, FADE + 300);
  }

  /** Fetches a picture (with the close view laid in it, and a pan's second picture) and waits until it can be drawn. */
  private fetchPlate(name: string): Promise<void> {
    return this.ready[name] ??= (async () => {
      const el = this.plates[name];
      const imgs = [...el.querySelectorAll<HTMLImageElement>('img[data-src]')];
      await Promise.all(imgs.map((img) => { img.src = img.dataset.src!; delete img.dataset.src; return img.decode().catch(() => {}); }));
    })();
  }

  private shotOf(i: number): Shot & { at: number } {
    for (let j = i; j >= 0; j--) { const s = this.spec.shots[this.lines[j].id]; if (s) return { at: j, ...s }; }
    return { at: 0, plate: 'day', to: [960, 540, 1] };
  }

  /** Starts loading line i: its voice into the browser's cache, its shot's pictures. */
  private load(i: number): Promise<Loaded> {
    if (i >= this.lines.length) return Promise.resolve({});
    return this.loads[i] ??= (async () => {
      const shot = this.shotOf(i);
      const pics = [shot.plate, ...(shot.beats ?? []).map((b) => b.pan).filter((p): p is string => !!p)].map((p) => this.fetchPlate(p));
      const file = this.spec.voiceFile(this.lines[i].cue);
      const voice = file && this.spec.exists(file) ? this.spec.url(file) : undefined;
      const fetched = voice ? fetch(voice).then((r) => (r.ok ? r.blob() : undefined)).then((b) => (b ? voice : undefined)).catch(() => undefined) : Promise.resolve(undefined);
      const [v] = await Promise.all([fetched, ...pics]);
      return { voice: v };
    })();
  }

  /** Seconds a line holds the page: its music lead, its voice at the game's speed, a breath. */
  private secs(i: number): number {
    const l = this.lines[i], d = this.spec.durations[l.id];
    const words = t(l.cue.text).length / 12;
    return (this.spec.lead[l.id] ?? 0) + (d ? d / RATE : Math.max(3, words * 0.6)) + GAP;
  }

  /** Waits `ms` of film time (a pause holds it); a tap, Skip or close ends it early. */
  private wait(ms: number, tap = true): Promise<boolean> {
    return new Promise((ok) => {
      let left = ms, last = performance.now(), done = false;
      const end = (tapped: boolean) => { if (!done) { done = true; ok(tapped); } };
      if (tap) this.wake = () => end(true);
      const step = () => {
        if (done) return;
        if (this.closed) return end(false);
        const now = performance.now();
        if (!this.paused) left -= now - last;
        last = now;
        if (left <= 0) end(false); else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  /** The camera's pose on a page right now, part way through its move. */
  private live(name: string): Pose | undefined {
    const r = this.rigs[name];
    return r ? r.pose(Math.min(1, r.t / r.ms)) : undefined;
  }
  private rig(name: string, pose: Path, ms: number): void {
    if (reduced()) { ms = 1; }
    this.rigs[name] = { pose, ms: Math.max(1, ms), t: 0 };
    this.plates[name].style.transform = place(pose(ms > 1 ? 0 : 1));
  }
  /** A shot: one move to `to` (none if the camera is there), then either a hold or one slow push over the whole shot. */
  private shoot(name: string, from: Pose | null, to: Pose, push: Pose | undefined, secs: number): number {
    if (push) {
      // A push that starts where the camera already is (the same page, the line before): it goes on from there.
      const a = from && !from.every((v, i) => Math.abs(v - to[i]) < 0.01) ? from : to;
      this.rig(name, from === null ? glidePose(to, push) : movePose(a, push, easeSlow), secs * 1000);
      this.cam[name] = push;
      return 0;
    }
    const same = !!from && from.every((v, i) => Math.abs(v - to[i]) < 0.01);
    const move = same || !from ? 0 : Math.min(secs, glideSecs(from, to));
    this.rig(name, same || !from ? () => to : glidePose(from, to), move * 1000);
    this.cam[name] = to;
    return move;
  }
  private light(name: string, spot: number[] | undefined, ms = 1100): void {
    const s = this.plates[name].querySelector<HTMLElement>('.spot');
    if (!s) return;
    const was = Number(getComputedStyle(s).opacity);
    if (!spot) { s.animate([{ opacity: was }, { opacity: 0 }], { duration: 600, fill: 'forwards' }); return; }
    const tf = `translate(${spot[0]}px,${spot[1]}px) scale(${spot[2]},${spot[2] * (spot[3] ?? 1.6)})`;
    s.animate([{ transform: was > 0.05 ? getComputedStyle(s).transform : tf, opacity: was }, { transform: tf, opacity: 1 }], { duration: Math.max(1100, ms), easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards' });
  }
  private veil(el: HTMLElement, to: number, ms: number): void {
    el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: to }], { duration: ms, fill: 'forwards', easing: 'ease-in-out' });
  }
  /** 4b: a soft warm light drifts low across the dark passage, right to left. */
  private glow(name: string): void {
    const g = document.createElement('div');
    g.className = 'glow';
    this.plates[name].append(g);
    const at = ([x, y]: number[]) => `translate(${x}px,${y}px) scale(1.6)`;
    g.animate([{ transform: at(GLOW.from) }, { transform: at(GLOW.to) }], { duration: GLOW.ms, easing: 'ease-in-out', fill: 'forwards' });
    g.animate([{ opacity: 0 }, { opacity: 1, offset: 0.17 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: GLOW.ms + 1200, fill: 'forwards' }).finished.then(() => g.remove(), () => g.remove());
  }
  /** 5b: the bell on the kitchen board swings on its spring, twice, and dotted rings go out from it. */
  private ring(el: HTMLElement): void {
    const bell = el.querySelector('.bell'), waves = el.querySelector('[data-draw=bell-waves]');
    const swing = [0, 22, -18, 14, -10, 6, -3, 0].map((d) => ({ transform: `rotate(${d}deg)` }));
    for (const delay of [0, 1500]) {
      bell?.animate(swing, { duration: 1300, delay, easing: 'ease-in-out' });
      waves?.animate([{ opacity: 0 }, { opacity: 0.95, offset: 0.15 }, { opacity: 0.95, offset: 0.6 }, { opacity: 0 }], { duration: 1300, delay });
    }
  }
  /** 5d: the camera turns from one picture to the next, one glide across both, the second fading in on the way. */
  private pan(name: string, b: Beat, ms: number): void {
    const next = this.plates[b.pan!];
    this.show(b.pan!);
    this.shoot(name, null, this.cam[name], b.to, ms / 1000);
    this.shoot(b.pan!, null, b.from!, b.land, ms / 1000);
    this.plates[name].animate([{ opacity: 1 }, { opacity: 1, offset: 0.3 }, { opacity: 0, offset: 0.7 }, { opacity: 0 }], { duration: ms, fill: 'forwards' });
    next.animate([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], { duration: ms, fill: 'forwards' });
    this.onPlate = b.pan!;
  }
  /** A line's words split into pages of at most two lines, at the window's subtitle size. */
  private pages(text: string): string[] {
    const m = this.measure;
    m.style.width = `${this.sub.clientWidth - 2 * parseFloat(getComputedStyle(this.sub).paddingLeft)}px`;
    const lh = parseFloat(getComputedStyle(m).lineHeight);
    const fits = (s: string) => { m.textContent = s; return m.offsetHeight <= 2 * lh + 2; };
    if (fits(text)) return [text];
    const cjk = /[\u3400-\u9fff]/.test(text);
    const parts = text.split(cjk ? /(?<=[。！？；，])/ : /(?<=[.!?;:,])\s+/);
    const out: string[] = []; let run = '';
    for (const p of parts) {
      const next = run ? run + (cjk ? '' : ' ') + p : p;
      if (run && !fits(next)) { out.push(run); run = p; } else run = next;
    }
    if (run) out.push(run);
    return out;
  }
  private caption(line: FilmLine, page: string): void {
    if (line.cue.kind === 'title') { this.title.textContent = page; this.title.style.opacity = '1'; this.sub.style.opacity = '0'; return; }
    this.title.style.opacity = '0';
    (this.sub.querySelector('b') as HTMLElement).textContent = line.speaker ? t(line.speaker) : '';
    (this.sub.querySelector('span') as HTMLElement).textContent = page;
    this.sub.style.opacity = '1';
  }
  private volume(to: number, ms: number): void {
    const a = this.music;
    if (!a) return;
    const from = a.volume, my = ++this.musicFade, src = a.src;
    let left = ms, last = performance.now();
    const step = () => {
      if (my !== this.musicFade || a.src !== src) return; // the pool gave the element to a newer sound
      const now = performance.now(); if (!this.paused) left -= now - last; last = now;
      const k = Math.min(1, 1 - left / ms);
      a.volume = Math.min(1, Math.max(0, from + (to - from) * k));
      if (k < 1) requestAnimationFrame(step); else if (to === 0) a.pause();
    };
    step();
  }

  /** Holds everything while a panel pauses the scene or the page is hidden. */
  setPaused(p: boolean): void {
    if (this.closed || p === this.paused) return;
    this.paused = p;
    if (this.music && this.music.volume > 0) void (p ? this.music.pause() : this.music.play().catch(() => {}));
    if (this.ambience) void (p ? this.ambience.pause() : this.ambience.play().catch(() => {}));
    for (const a of this.root.getAnimations({ subtree: true })) p ? a.pause() : a.playState === 'paused' && a.play();
    if (this.voiceEl) void (p ? this.voiceEl.pause() : !this.voiceEl.ended && this.voiceEl.currentTime > 0 && this.voiceEl.play().catch(() => {}));
  }

  /** A tap: the line on the page ends now and the next one starts. */
  next(): void { if (!this.paused) this.wake?.(); }

  /** Skip, or the scene going away: the music fades, the page fades out and is removed. Resolves the film as 'closed'. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.wake?.();
    this.voiceEl?.pause();
    this.volume(0, 700);
    this.ambience?.pause();
    this.finish?.('closed');
  }

  /** Takes the page away (the Room is drawn under it by now). */
  remove(): void {
    if (!this.closed) { this.closed = true; this.voiceEl?.pause(); this.volume(0, 700); }
    if (this.ambience) { this.ambience.pause(); this.ambience.loop = false; this.ambience.volume = 1; }
    // The two audio elements go back to the shared pool as the game expects them: no loop, full volume, no handlers.
    // (A pooled element left looping never ends, and the next voice that takes it would hold its line forever.)
    if (this.music) this.music.loop = false; // pooledAudio also resets loop and volume when it hands the element out again
    if (this.voiceEl) { this.voiceEl.onended = null; this.voiceEl.onerror = null; }
    for (const f of this.off) f();
    cancelAnimationFrame(this.frame);
    this.root.classList.remove('on');
    setTimeout(() => this.root.remove(), 450);
  }

  /** Plays the film from line `start` (the director page starts anywhere); resolves 'done' after its last line, 'closed' on Skip. */
  play(start = 0): Promise<'done' | 'closed'> {
    return new Promise((resolve) => {
      this.finish = resolve;
      void this.run(start).then(() => { if (!this.closed) { this.closed = true; this.finishedOk = true; resolve('done'); } });
    });
  }

  private async run(start: number): Promise<void> {
    const lines = this.lines;
    // One audio element for the music and one for every voice: on an iPhone only elements a tap has played can sound.
    // Settings' Music switch covers the intro's music too.
    const MUSIC = this.spec.music;
    if (MUSIC && this.spec.exists(MUSIC.file) && getMusicOn()) { this.music = pooledAudio(this.spec.url(MUSIC.file)); this.music.loop = true; this.music.volume = 0; this.music.preload = 'auto'; }
    this.voiceEl = pooledAudio('');
    const AMB = this.spec.ambience;
    if (AMB && this.spec.exists(AMB.file) && getMusicOn()) {
      const a = this.ambience = pooledAudio(this.spec.url(AMB.file));
      a.loop = true; a.volume = AMB.volume; a.preload = 'auto';
    }
    for (let k = start; k < start + AHEAD; k++) void this.load(k);
    await timeout(this.load(start), LATE_MS);
    if (this.closed) return;
    for (let i = start; i < lines.length && !this.closed; i++) {
      this.index = i;
      this.onLine?.(i);
      for (let k = 1; k <= AHEAD; k++) void this.load(i + k);
      const got = (await timeout(this.load(i), LATE_MS)) || {};
      if (this.closed) break;
      const line = lines[i], entry = this.spec.shots[line.id], secs = this.secs(i), lead = this.spec.lead[line.id] ?? 0;
      this.cue = line.cue;
      const shot = this.shotOf(i);
      // A part's stop: its title over the part's first page, held still and a little darker; the camera starts after Continue.
      const stop = this.spec.stops?.[i];
      if (stop && i !== start) {
        if (shot.to) this.frameShot(i, { ...shot, push: undefined, beats: undefined, spot: undefined }, undefined, secs);
        this.veil(this.dark, 0.45, 900);
        await this.halt(stop);
        if (this.closed) break;
        this.veil(this.dark, 0, 900);
      }
      if (entry || i === start) this.frameShot(i, shot, entry, secs);
      if (i === start && this.music) { this.music.currentTime = 0; void this.music.play().catch(() => {}); this.volume(MUSIC!.full, 1); }
      if (i === start && this.ambience) void this.ambience.play().catch(() => {});
      if (lead) await this.wait(lead * 1000, false); // the music alone, before the first words
      if (this.closed) break;
      if (i === start + 1 && MUSIC) this.volume(MUSIC.under, 1500);
      if (i === lines.length - 1) { this.volume(0, Math.max(3000, (secs - lead) * 1000)); this.fadeAmbience(Math.max(3000, (secs - lead) * 1000)); } // slowly away over the last line
      const v = this.voiceEl, voiced = !!got.voice;
      let ended: Promise<void> = Promise.resolve();
      if (voiced) {
        v.src = got.voice!;
        v.preservesPitch = true;
        ended = new Promise<void>((ok) => { v.onended = () => ok(); v.onerror = () => ok(); });
        v.playbackRate = RATE;
        void v.play().then(() => { v.playbackRate = RATE; }, () => {});
      }
      const ps = this.pages(t(line.cue.text)), total = ps.reduce((s, p) => s + p.length, 0);
      const hold = (secs - GAP - lead) * 1000;
      let tapped = false;
      for (const p of ps) {
        this.caption(line, p);
        if (await this.wait(hold * p.length / total)) { tapped = true; break; }
        if (this.closed) break;
      }
      if (this.closed) break;
      if (tapped) v.pause();
      else {
        if (voiced) await timeout(ended, 1500); // a voice a little longer than its table entry finishes first
        if (getWaitForMe()) await this.wait(1e9);
        else await this.wait(GAP * 1000, false);
      }
    }
    if (!this.closed) { this.sub.style.opacity = '0'; this.title.style.opacity = '0'; }
  }

  /** A part's stop: the words go, its title and Continue show, and the film waits for a tap, Space or an arrow. */
  private async halt(title: string): Promise<void> {
    this.sub.style.opacity = '0';
    this.title.textContent = t(title); this.title.style.opacity = '1';
    this.go.classList.add('on');
    await this.wait(1e9);
    this.go.classList.remove('on');
    this.title.style.opacity = '0';
  }
  /** At the end: a title and a row of buttons (Watch again, go on), both already translated; resolves with the button's place. */
  async choose(title: string, labels: string[]): Promise<number> {
    if (this.closed && !this.finishedOk) return -1;
    this.sub.style.opacity = '0';
    (this.root.querySelector('.skip') as HTMLElement).style.visibility = 'hidden';
    this.title.textContent = title; this.title.style.opacity = '1';
    const row = this.root.querySelector('.ends') as HTMLDivElement;
    row.replaceChildren();
    return new Promise<number>((ok) => {
      labels.forEach((label, k) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = k === 0 ? 'go' : 'go second'; b.textContent = label;
        b.addEventListener('click', (e) => { e.stopPropagation(); row.classList.remove('on'); ok(k); });
        row.append(b);
      });
      row.classList.add('on');
      (row.firstElementChild as HTMLButtonElement | null)?.focus({ preventScroll: true });
    });
  }
  private fadeAmbience(ms: number): void {
    const a = this.ambience;
    if (!a) return;
    const from = a.volume; let left = ms, last = performance.now();
    const step = () => {
      if (this.ambience !== a) return;
      const now = performance.now(); if (!this.paused) left -= now - last; last = now;
      a.volume = Math.max(0, from * left / ms);
      if (left > 0) requestAnimationFrame(step); else a.pause();
    };
    step();
  }

  /** A new shot: its picture, its camera, its light, its later beats. */
  private frameShot(i: number, shot: Shot & { at: number }, entry: Shot | undefined, secs: number): void {
    const lines = this.lines;
    let groupSecs = 0;
    for (let j = i; j < lines.length && (j === i || !this.spec.shots[lines[j].id] || (this.spec.shots[lines[j].id].fx && !this.spec.shots[lines[j].id].to)); j++) groupSecs += this.secs(j);
    if (shot.to) {
      // From where the camera is now, mid-move or not, so a new line never jumps (Gloria, 18 Dec: no 抖动).
      let start: Pose = this.live(shot.plate) ?? this.cam[shot.plate] ?? shot.to;
      if (this.onPlate !== shot.plate) {
        if (this.onPlate) this.plates[this.onPlate].animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, fill: 'forwards' });
        this.show(shot.plate);
        this.plates[shot.plate].animate([{ opacity: 0 }, { opacity: 1 }], { duration: i === 0 ? 1200 : FADE, fill: 'forwards' });
        this.veil(this.dark, 0, FADE);
        start = shot.to; // a cut to another picture lands on its shot, still
        this.plates[shot.plate].querySelectorAll<HTMLElement>('.draw').forEach((d) => { d.getAnimations().forEach((x) => { if (!(x instanceof CSSAnimation)) x.cancel(); }); d.style.opacity = '0'; });
        this.onPlate = shot.plate;
      }
      this.show(shot.plate);
      this.sweep([shot.plate, ...(shot.beats ?? []).map((b) => b.pan).filter((p): p is string => !!p)]);
      const moved = this.shoot(shot.plate, start, shot.to, shot.push, groupSecs);
      this.light(shot.plate, shot.spot, moved * 1000);
      const el = this.plates[shot.plate];
      for (const b of shot.beats ?? []) {
        void this.wait(b.at * 1000, false).then(() => {
          if (this.closed || this.onPlate !== shot.plate) return;
          const ms = b.ms ?? 4000;
          if (b.ring) return this.ring(el);
          if (b.pan) return this.pan(shot.plate, b, ms);
          if (b.to) this.shoot(shot.plate, null, this.live(shot.plate) ?? this.cam[shot.plate], b.to, ms / 1000);
          if (b.draw) el.querySelector(`[data-draw=${b.draw}]`)?.animate([{ opacity: 0 }, { opacity: 0.9 }], { duration: 1800, delay: ms * 0.55, easing: 'ease-in-out', fill: 'forwards' });
        });
      }
    }
    const v = shot.fx === 'vignette' || (shot.fx !== undefined && !shot.to && this.vignette);
    if (v !== this.vignette) { this.veil(this.vig, v ? 1 : 0, 600); this.vignette = v; }
    if (entry?.fx === 'dim') this.veil(this.dark, 0.85, Math.min(4500, secs * 1000));
    if (entry?.fx === 'glow') this.glow(shot.plate);
    // Someone who walks in: hidden until their shot, then they step out of the door.
    for (const who of Object.keys(this.spec.enter)) if (i === 0) this.root.querySelectorAll<HTMLElement>(`[data-who=${who}]`).forEach((e) => { e.style.opacity = '0'; });
    if (entry?.enter) {
      const e = this.spec.enter[entry.enter];
      this.root.querySelectorAll<HTMLElement>(`[data-who=${entry.enter}]`).forEach((el) => {
        el.animate([{ opacity: 0, transform: `translateX(${e.dx}px)` }, { opacity: 1, offset: 0.35 }, { opacity: 1, transform: 'none' }], { duration: e.ms, delay: 300, easing: 'ease-out', fill: 'forwards' });
      });
    }
  }
}
