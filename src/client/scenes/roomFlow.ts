import * as Phaser from 'phaser';
import type { GameState, PublicContent } from '../../shared/content.ts';
import { arrival } from '../../shared/cues.ts';
import { route } from '../../shared/engine.ts';
import type { Reply } from '../api.ts';
import { t } from '../i18n.ts';
import { heard } from '../plan.ts';
import { noticeText, roomsOpened } from '../roomScreen.ts';
import { unlockTags } from '../room/cat.ts';
import { newFind } from '../room/found.ts';
import { Card } from '../ui/Card.ts';
import { playCues } from '../ui/CuePlayer.ts';
import { notify } from '../ui/Notice.ts';
import { entry } from './entry.ts';
import { sound, stage, steps } from './Event.ts';

// What follows an action, a talk or a trip in a room, apart from the Room scene itself (speed plan, clean-up C4): the
// redraw after async steps, telling what an action added, the rooms it opened, and what shows on arrival. Room.ts,
// Talk.ts, Hint.ts and room/people.ts share these; none of them needs the Room class to call them.

/** What these steps use of the Room scene. Any other scene (a talk) gets restarted instead of refreshed. */
interface RoomLike extends Phaser.Scene { refresh(): unknown; call(): Promise<unknown>; playing: boolean; heardHere: Set<string> }
const asRoom = (scene: Phaser.Scene): RoomLike | undefined => {
  const r = scene as Partial<RoomLike>;
  return typeof r.refresh === 'function' && typeof r.call === 'function' ? (scene as RoomLike) : undefined; // only Room has both
};

/** Emitted on a Room once create() has drawn it (create is async: Phaser's CREATE comes before the drawing). */
export const ROOM_DRAWN = 'room-drawn';

/** Emitted on a Room just before refresh destroys its layer: what the layer armed (an update handler) stops then. */
export const LAYER_GONE = 'layer-gone';

/** Calls `fn` once, when the scene's layer goes (refresh) or the scene shuts down, whichever comes first. */
export function untilRedrawn(scene: Phaser.Scene, fn: () => void): void {
  const once = () => {
    scene.events.off(Phaser.Scenes.Events.SHUTDOWN, once);
    scene.events.off(LAYER_GONE, once);
    fn();
  };
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, once);
  scene.events.once(LAYER_GONE, once);
}

/**
 * Redraws a scene after its async steps (a card, a trip, a hint): a Room refreshes what changed, another scene restarts.
 * A scene stopped meanwhile (Restart, a talk, the reveal) stays stopped; a scene paused under a panel redraws when the panel closes.
 */
export function redraw(scene: Phaser.Scene): void {
  const room = asRoom(scene);
  const go = () => void (room ? room.refresh() : scene.scene.restart());
  if (scene.sys.isActive()) return go();
  if (!scene.sys.isPaused()) return;
  scene.events.once(Phaser.Scenes.Events.RESUME, go);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.RESUME, go)); // stopped instead: no stale redraw later
}

/**
 * Everything the action added to the notebook (except `skip`, shown already), what Poirot now holds (`notice:got:<id>`),
 * the notice of a room it unlocked, then Solve's ready notice and the events, in order. Nothing changes silently.
 */
export async function tell(scene: Phaser.Scene, pub: PublicContent, out: Reply, ...skip: string[]) {
  for (const id of out.added) if (!skip.includes(id)) { await entry(scene, pub, out, id); await newFind(scene, pub, out.state, id); }
  for (const id of out.added) if (pub.cues[`notice:got:${id}`]) notify(scene, noticeText(pub, `notice:got:${id}`), { icon: 'key', priority: 'room' });
  const own = roomsOpened(pub, out);
  for (const area of own) notify(scene, noticeText(pub, `notice:room:${area}`), { icon: 'key', priority: 'room' });
  for (const area of newlyOpen(pub, out.state)) if (!own.includes(area)) { // review fix S12: no room opens silently
    const a = pub.areas.find((x) => x.id === area), name = t(a?.tag ?? a?.name ?? area); // the door tag's short name
    notify(scene, t('{room} is open now.').replace('{room}', name), { icon: 'key', priority: 'room' });
  }
  unlockTags(scene, pub, out.state); // mid-talk the room redraws only once the list closes: the lock goes with the notice
  const room = asRoom(scene);
  for (const ev of out.events) {
    if (/^act:\d+$/.test(ev)) { // acts are hidden gates (round 9, D1): no act says so
      if (pub.cues[`notice:${ev}`]) notify(scene, noticeText(pub, `notice:${ev}`), { icon: 'clock', priority: 'act' });
    } else if (ev === 'ready') { // review fix M2, D3: Solve opens (act 4 and the torn letter), never in the creak's step
      if (pub.cues['notice:ready']) notify(scene, noticeText(pub, 'notice:ready'), { icon: 'clock', priority: 'act' });
    } else if (pub.events[ev]) {
      const call = pub.events[ev].call;
      if (call && out.state.area !== pub.events[ev].area) { // a call from another room: its creak and a notice; the cat goes up itself
        sound(call.sound, true);
        for (const key of heard(pub, out.state)) if (key.startsWith(`notice:${ev.toLowerCase()}:`) && !room?.heardHere.has(key)) {
          room?.heardHere.add(key);
          notify(scene, noticeText(pub, key), { icon: 'sound', priority: 'call' });
        }
        continue;
      }
      if (room) room.playing = true;
      try { await stage(scene, pub, out.state, ev); } finally { if (room) room.playing = false; }
      if (call && room) await room.call(); // EV2 ends with the meow: Poirot comes and finds the moved vases (PO4)
    }
  }
}

/** The rooms the cat could reach at the last look, per night (Restart forgets them). */
let reachable: { night: number; open: Set<string> } | undefined;
const openRooms = (pub: PublicContent, s: GameState): Set<string> => new Set(pub.areas.filter((a) => a.id === s.area || route(pub, s, a.id).length > 0).map((a) => a.id));

/** Remembers what is open now, once per night: a reload or a new game announces nothing. */
export function primeOpen(pub: PublicContent, s: GameState): void {
  if (reachable?.night !== (s.actStartedAt[1] ?? 0)) newlyOpen(pub, s);
}

/** The rooms open now that were not at the last look (none the first time a night is seen); remembers the new set. */
export function newlyOpen(pub: PublicContent, s: GameState): string[] {
  const night = s.actStartedAt[1] ?? 0, open = openRooms(pub, s);
  const before = reachable?.night === night ? reachable.open : undefined;
  reachable = { night, open: before ? new Set([...before, ...open]) : open };
  return before ? [...open].filter((a) => !before.has(a)) : [];
}

/**
 * What shows when the cat arrives (see `arrival`): the answered call's event, the room's subtitle, its card, or nothing.
 * An answered call ends with the meow (EV2: Poirot comes and finds the moved vases).
 */
export async function arrive(scene: Phaser.Scene, pub: PublicContent, before: GameState, out: Reply) {
  const a = arrival(pub, before, out.state);
  if (!a) return;
  const room = asRoom(scene);
  if ('event' in a) {
    if (room) room.playing = true;
    try { await steps(scene, pub, a.event); } finally { if (room) room.playing = false; }
    if (pub.events[a.event]?.call && room) await room.call();
  } else if ('cues' in a) await playCues(scene, pub, a.cues);
  else await new Card(scene).show(a.card.name, a.card.text);
}
