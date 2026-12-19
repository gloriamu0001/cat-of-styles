// Keyboard focus (spec: Keyboard): Tab and Shift+Tab move through what you can click, Enter or Space acts, and the
// focused thing shows its gilt ring. A window opens its own group, so Tab stays inside it until it closes.
import type * as Phaser from 'phaser';

export interface Focusable {
  /** The object that must be active, visible and in a running scene for the item to take focus. */
  obj: Phaser.GameObjects.GameObject & { visible?: boolean };
  /** Shows or hides the focus ring. */
  ring: (on: boolean) => void;
  act: () => void;
  /** False skips it (a greyed button). */
  can?: () => boolean;
}

const groups: { items: Focusable[]; at?: Focusable }[] = [{ items: [] }];
const top = () => groups[groups.length - 1];

const shown = (i: Focusable): boolean => {
  if (i.can && !i.can()) return false;
  const o = i.obj;
  let p: (Phaser.GameObjects.GameObject & { visible?: boolean; parentContainer?: Phaser.GameObjects.Container }) | null | undefined = o;
  for (; p; p = p.parentContainer) if (!p.active || p.visible === false) return false;
  return !!o.scene?.sys.isActive();
};

const set = (g: (typeof groups)[number], item?: Focusable) => {
  g.at?.ring(false);
  g.at = item;
  item?.ring(true);
};

/** The index Tab (or Shift+Tab, `back`) moves to from `k` among `n` items; -1 means nothing has focus yet. */
export const nextFocus = (k: number, n: number, back: boolean): number => (k < 0 ? (back ? n - 1 : 0) : (k + (back ? n - 1 : 1)) % n);

let bound = false;
function bind() {
  if (bound || typeof window === 'undefined') return;
  bound = true;
  window.addEventListener('keydown', (e) => {
    const g = top();
    g.items = g.items.filter((i) => i.obj.active);
    if (e.key === 'Tab') {
      const live = g.items.filter(shown);
      if (!live.length) return;
      e.preventDefault();
      const k = g.at ? live.indexOf(g.at) : -1;
      set(g, live[nextFocus(k, live.length, e.shiftKey)]);
    } else if ((e.key === 'Enter' || e.key === ' ') && g.at && shown(g.at) && !e.repeat) {
      e.preventDefault();
      e.stopImmediatePropagation(); // the scene's own Enter (a card's next page) must not act too
      g.at.act();
    }
  }, true);
  window.addEventListener('pointerdown', () => set(top())); // a mouse or a finger: the ring goes until the next Tab
}

/**
 * Adds an item to the current group (the open window's, else the page's), in Tab order. Returns its removal. `page`
 * puts it in the page's group whatever is open (the menu bar, redrawn by a language switch under a window).
 */
export function focusable(item: Focusable, page = false): () => void {
  bind();
  const g = page ? groups[0] : top();
  g.items.push(item);
  return () => {
    g.items = g.items.filter((i) => i !== item);
    if (g.at === item) set(g);
  };
}

/** Opens a group for a window: until the returned function closes it, Tab moves only through what is added after this. */
export function pushFocus(): () => void {
  bind();
  const g = { items: [] as Focusable[], at: undefined as Focusable | undefined };
  groups.push(g);
  return () => {
    set(g);
    const i = groups.indexOf(g);
    if (i > 0) groups.splice(i, 1);
  };
}
