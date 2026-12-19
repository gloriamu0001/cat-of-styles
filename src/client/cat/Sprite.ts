// The cat as drawn animation: one sprite sheet per state, cut from Jimeng clips by tools/cat-anim.py. Same controls as the
// puppet (the walker sets `drive` and calls `stride`; the room calls `act` or `play`). A state without a sheet shows the
// walk's first frame, a cat standing still.
import * as Phaser from 'phaser';
import { has, url } from '../assets.ts';
import { Mood, SHOT_MS, type CatState, type Drive } from './mood.ts';
import { STRIDE } from './pose.ts';
import { frameOf, type Anim, type Heading } from './sheet.ts';

const HOP = 0.16; // how high the in-place jump (the Jump up action) rises, in cat heights, as the puppet's

/** Under assets/. */
export const ANIM_FILE = 'images/character/crumpet-anim/anim.json';

/** Which sheet a state plays, and how: by steps walked, by the action's progress, or looping on the clock. */
const SHOWS: Record<CatState, { sheet: CatState; by: 'steps' | 'progress' | 'clock' | 'hold' }> = {
  stand: { sheet: 'walk', by: 'hold' },
  walk: { sheet: 'walk', by: 'steps' },
  crawl: { sheet: 'crawl', by: 'clock' },
  jump: { sheet: 'jump', by: 'progress' },
  land: { sheet: 'walk', by: 'hold' },
  sniff: { sheet: 'sniff', by: 'progress' },
  meow: { sheet: 'meow', by: 'progress' },
  paw: { sheet: 'paw', by: 'progress' },
  idle: { sheet: 'idle', by: 'clock' },
  sit: { sheet: 'sit', by: 'clock' },
  sleep: { sheet: 'sleep', by: 'clock' },
};

function animOf(scene: Phaser.Scene): Anim | undefined {
  const j = scene.cache.json.exists(ANIM_FILE) ? scene.cache.json.get(ANIM_FILE) : undefined;
  return j?.states?.walk ? (j as Anim) : undefined;
}

/** Queues the sheet list and, once it is in, the sheets. Call from preload. Nothing happens when the list is missing. */
export function loadCatAnim(scene: Phaser.Scene) {
  const sheets = () => {
    for (const s of Object.values(animOf(scene)?.states ?? {})) {
      if (s && !scene.textures.exists(s.file)) scene.load.spritesheet(s.file, url(s.file), { frameWidth: s.w, frameHeight: s.h });
    }
  };
  if (scene.cache.json.exists(ANIM_FILE)) return sheets();
  if (!has(ANIM_FILE)) return;
  scene.load.once(`filecomplete-json-${ANIM_FILE}`, sheets);
  scene.load.json(ANIM_FILE, url(ANIM_FILE));
}

/** The drawn cat at (x, y) (its ground centre), fitted so the walk frame fills a w by h box; undefined without the walk sheet. */
export function makeCatSprite(scene: Phaser.Scene, x: number, y: number, w: number, h: number): CatSprite | undefined {
  const anim = animOf(scene);
  if (!anim || !scene.textures.exists(anim.states.walk!.file)) return undefined;
  return new CatSprite(scene, anim, x, y, Math.min(w / anim.states.walk!.w, h / anim.states.walk!.h));
}

export class CatSprite {
  readonly container: Phaser.GameObjects.Container;
  facing: 1 | -1 = 1;
  /** The depth scale the walker sets (1 at the floor line, smaller toward the back). */
  scale = 1;
  drive: Drive = { moving: false, low: false };
  /** Which walk sheet the walker's last step plays (sheet.ts headingOf). */
  heading: Heading = 'walk';
  private mood = new Mood();
  private img: Phaser.GameObjects.Sprite;
  private phase = 0;
  private since = 0; // ms in the current state, for clock-driven sheets
  private state: CatState = 'stand';
  private anim: Anim;
  private fit: number;

  constructor(scene: Phaser.Scene, anim: Anim, x: number, y: number, fit: number) {
    this.anim = anim;
    this.fit = fit;
    const walk = anim.states.walk!;
    this.img = scene.add.sprite(0, 0, walk.file, 0).setOrigin(0.5, 1);
    this.container = scene.add.container(x, y, [this.img]);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.tick, this);
    this.container.once(Phaser.GameObjects.Events.DESTROY, () => scene.events.off(Phaser.Scenes.Events.UPDATE, this.tick, this));
    this.tick(0, 0);
  }

  stride(dist: number) { this.phase += Math.abs(dist) / STRIDE; }

  act(state: CatState) { this.mood.act(state); }

  wake() { this.mood.wake(); }

  talk(on: boolean) { this.mood.talk(on); }

  play(state: CatState): Promise<void> {
    this.act(state);
    // The scene clock, not setTimeout: a panel pauses the scene, so the step waits with it and its arrival is not lost.
    return new Promise((r) => this.container.scene.time.delayedCall(SHOT_MS[state] ?? 0, () => r()));
  }

  private tick(_time: number, delta: number) {
    const { state, p } = this.mood.step(delta, this.drive);
    if (state !== this.state) { this.state = state; this.since = 0; }
    this.since += delta;
    const show = SHOWS[state];
    const sheet = this.anim.states[state === 'walk' && this.anim.states[this.heading] ? this.heading : show.sheet];
    const s = sheet && this.img.scene.textures.exists(sheet.file) ? sheet : this.anim.states.walk!;
    const by = s !== sheet ? 'hold' : state === 'crawl' && this.drive.moving ? 'steps' : show.by;
    // A jump the walker drives rises along its path; a jump action in place gets a hop (the sheet holds the pose only).
    const hop = state === 'jump' && this.drive.air === undefined ? -HOP * this.anim.states.walk!.h * Math.sin(Math.PI * p) : 0;
    this.img.setTexture(s.file, frameOf(s, by, { phase: this.phase, p, t: this.since })).setY(hop);
    const flip = s === this.anim.states.toward || s === this.anim.states.away ? 1 : this.facing * this.anim.faces; // seen from front or back: no mirror flip mid-walk
    this.container.setScale(this.fit * this.scale * flip, this.fit * this.scale);
  }
}
