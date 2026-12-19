// Player settings kept in the browser, apart from the save. The Settings panel switches them; the players read them.
const WAIT = 'cat-of-styles:wait';

/**
 * "Speech advance" (Settings): true is Manual, a line waits for the player to go on; false is Auto (the default), a line
 * goes on by itself when its voice ends. The key keeps its old name ("Wait for me"), so a player's choice carries over.
 */
export function getWaitForMe(): boolean {
  try { return localStorage.getItem(WAIT) === '1'; } catch { return false; } // no storage: the default, lines go on
}

export function setWaitForMe(on: boolean): void {
  try { localStorage.setItem(WAIT, on ? '1' : '0'); } catch { /* a refusing storage only forgets the choice */ }
}

const MUSIC = 'cat-of-styles:music';

/** "Music" (Settings): the quiet background piece in the game (music.ts). On unless the player switched it off. */
export function getMusicOn(): boolean {
  try { return localStorage.getItem(MUSIC) !== '0'; } catch { return true; }
}

export function setMusicOn(on: boolean): void {
  try { localStorage.setItem(MUSIC, on ? '1' : '0'); } catch { /* a refusing storage only forgets the choice */ }
}

// No volume settings (stage 5d): every sound plays at full volume, and a level an older Settings stored is ignored.

/** One-off flags (the steps, the iPhone tip): a JSON array of the keys already used. The key keeps its old name (firstUse.ts, removed in stage 8). */
export const ONCE_KEY = 'cat-of-styles:firstuse';

let used: Set<string> | undefined;

/** The stored keys; a missing, broken or refusing storage (Safari private mode) counts as none. */
function stored(): Set<string> {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(ONCE_KEY) ?? '[]');
    return new Set(Array.isArray(list) ? list.filter((k) => typeof k === 'string') : []);
  } catch { return new Set(); }
}

const save = (keys: Set<string>) => { try { localStorage.setItem(ONCE_KEY, JSON.stringify([...keys])); } catch { /* the set in memory still holds it */ } };

/** True the first time `key` is asked, across reloads; then false. Without storage, once per page load. */
export function firstTime(key: string): boolean {
  used ??= stored();
  if (used.has(key)) return false;
  used.add(key);
  save(used);
  return true;
}

/** `key` counts as never used again (Settings, "Show the steps again"). */
export function forgetFirstTime(key: string): void {
  used ??= stored();
  used.delete(key);
  save(used);
}
