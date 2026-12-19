// What each state does to the cat's parts, as offsets from the cut picture. Pure maths, no Phaser.
// Frame: the cat faces +x (right), y points down, rotation is in radians and positive is clockwise. Offsets are rig pixels
// (the whole cat is about 340 by 380). A part rotates and scales around its pivot; the root around the cat's ground centre.
import type { CatState } from './mood.ts';

export interface PartPose { x: number; y: number; rot: number; sx: number; sy: number }
export const ROLES = ['head', 'body', 'tail', 'legFL', 'legFR', 'hindL', 'hind'] as const;
export type Role = (typeof ROLES)[number];
export interface Pose { root: PartPose; parts: Record<Role, PartPose>; lids: number; mouth: number }

/** Screen pixels walked per full step cycle (both front paws once), for the cat drawn at half its walk frame (FIGURES.cat). */
export const STRIDE = 128;

const rest = (): PartPose => ({ x: 0, y: 0, rot: 0, sx: 1, sy: 1 });
const still = (): Pose => ({ root: rest(), parts: Object.fromEntries(ROLES.map((r) => [r, rest()])) as Record<Role, PartPose>, lids: 0, mouth: 0 });
const TAU = Math.PI * 2;
/** 0 at the start and end of an action, 1 in its middle: actions ease in and out. */
const env = (p: number) => Math.max(0, Math.min(1, p / 0.15, (1 - p) / 0.15));

/** `p`: progress of a jump, landing or action (0 to 1). `phase`: step cycles walked. `t`: clock in ms (breathing, sway). */
export function pose(state: CatState, k: { p: number; phase: number; t: number }): Pose {
  const o = still();
  const { root, parts: q } = o;
  const breath = Math.sin((TAU * k.t) / 2600);
  const sway = Math.sin((TAU * k.t) / 1900);
  switch (state) {
    case 'idle':
      q.body.sy = 1 + 0.015 * breath;
      q.head.y = -2 * breath;
      q.head.rot = 0.06 * Math.sin((TAU * k.t) / 6000); // looks about
      q.tail.rot = 0.16 * sway;
      break;
    case 'sit': // settled: lower, head down a little, eyes half shut, tail wrapped close
      root.y = 3;
      q.body.sy = 0.97 + 0.012 * breath;
      q.head.rot = 0.16;
      q.head.y = 6;
      q.tail.rot = 0.45 + 0.04 * sway;
      o.lids = 0.45;
      break;
    case 'sleep': { // curled loaf, head down on the paws, slow deep breaths
      const deep = Math.sin((TAU * k.t) / 4200);
      root.sy = 0.74 + 0.025 * deep;
      root.sx = 1.12;
      q.head.y = 46;
      q.head.x = 12;
      q.head.rot = 0.38;
      q.tail.rot = 0.9;
      q.legFL.y = q.legFR.y = 8;
      o.lids = 1;
      break;
    }
    case 'walk':
    case 'crawl': {
      const s = Math.sin(TAU * k.phase);
      const low = state === 'crawl';
      const lift = low ? 8 : 20;
      q.legFL.y = -lift * Math.max(0, s);
      q.legFL.x = 10 * s;
      q.legFL.rot = -0.22 * s;
      q.legFR.y = -lift * Math.max(0, -s);
      q.legFR.x = -10 * s;
      q.legFR.rot = 0.22 * s;
      q.hindL.y = -lift * 0.7 * Math.max(0, -s);
      q.hindL.x = -8 * s;
      q.hind.rot = 0.1 * s;
      q.tail.rot = (low ? -0.8 : -0.25) + 0.12 * s;
      if (low) { // flat and long, head low and forward
        root.sy = 0.58;
        root.sx = 1.2;
        q.head.rot = 0.22;
        q.head.x = 22;
        q.head.y = 26;
      } else {
        root.y = -8 * Math.abs(s); // a bob per paw
        root.rot = 0.08; // leans into the walk, a little lower and longer than sitting
        root.sx = 1.04;
        root.sy = 0.95;
        q.head.y = 3 * Math.cos(2 * TAU * k.phase);
        q.head.rot = -0.04;
      }
      break;
    }
    case 'jump': { // p 0: crouched to spring; then stretched out, front paws reaching, tail streaming back
      const crouch = Math.max(0, 1 - k.p / 0.15);
      const fly = 1 - crouch;
      root.sy = 1 - 0.2 * crouch + 0.1 * fly;
      root.sx = 1 + 0.12 * crouch - 0.06 * fly;
      root.rot = fly * (0.25 * k.p - 0.18 * (1 - k.p)); // nose up rising, nose down falling
      q.head.y = 16 * crouch;
      q.head.rot = 0.12 * crouch;
      q.legFL.rot = q.legFR.rot = -0.55 * fly;
      q.legFL.x = q.legFR.x = 14 * fly;
      q.hind.rot = 0.35 * fly;
      q.hindL.x = -16 * fly;
      q.tail.rot = -0.2 * crouch - 0.75 * fly;
      break;
    }
    case 'land': { // squashed on touchdown, springing back
      const s = 1 - k.p;
      root.sy = 1 - 0.22 * s;
      root.sx = 1 + 0.14 * s;
      q.head.y = 14 * s;
      q.tail.rot = -0.4 * s;
      break;
    }
    case 'sniff': { // head down to the thing, nose twitching
      const e = env(k.p);
      root.rot = 0.12 * e;
      q.head.rot = 0.5 * e;
      q.head.x = 28 * e;
      q.head.y = 44 * e + 2.5 * e * Math.sin(k.t / 30);
      q.tail.rot = 0.16 * sway;
      break;
    }
    case 'meow': { // head up, mouth open
      const e = env(k.p);
      root.sy = 1 + 0.04 * e;
      q.head.rot = -0.3 * e;
      q.head.y = -8 * e;
      q.tail.rot = -0.3 * e;
      o.mouth = Math.min(1, Math.max(0, 1.5 * Math.sin(Math.PI * k.p)));
      break;
    }
    case 'paw': { // a front paw up, batting twice
      const e = env(k.p);
      const bat = Math.sin(TAU * 2 * k.p);
      q.legFL.rot = -(0.9 + 0.3 * bat) * e;
      q.legFL.y = -22 * e;
      q.legFL.x = 10 * e;
      q.head.rot = 0.12 * e;
      q.tail.rot = 0.3 * bat * e;
      break;
    }
  }
  return o;
}

const mix = (a: PartPose, b: PartPose, w: number): PartPose =>
  ({ x: a.x * (1 - w) + b.x * w, y: a.y * (1 - w) + b.y * w, rot: a.rot * (1 - w) + b.rot * w, sx: a.sx * (1 - w) + b.sx * w, sy: a.sy * (1 - w) + b.sy * w });

/** The pose `w` of the way from `a` to `b` (0 is a, 1 is b): a smooth change of state. */
export function blend(a: Pose, b: Pose, w: number): Pose {
  return {
    root: mix(a.root, b.root, w),
    parts: Object.fromEntries(ROLES.map((r) => [r, mix(a.parts[r], b.parts[r], w)])) as Record<Role, PartPose>,
    lids: a.lids * (1 - w) + b.lids * w,
    mouth: a.mouth * (1 - w) + b.mouth * w,
  };
}
