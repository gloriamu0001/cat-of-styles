// One panel at a time over a paused scene: notebook, map, suspects or settings. Owner: lane D.
import * as Phaser from 'phaser';
import type { GameState, PublicContent } from '../../shared/content.ts';
import { TREE } from '../../shared/tree.ts';
import { getState, shiftClock } from '../api.ts';
import { has } from '../assets.ts';
import { need } from '../loader.ts';
import { t } from '../i18n.ts';
import { faceFile } from '../panels/face.ts';
import * as map from '../panels/map.ts';
import { panelBelow } from '../panels/model.ts';
import { asPlayed } from '../panels/notebookModel.ts';
import * as notebook from '../panels/notebook.ts';
import * as settings from '../panels/settings.ts';
import * as suspects from '../panels/suspects.ts';
import { MAP_PIC } from '../ui/FloorPlan.ts';
import { closeButton } from '../ui/CloseButton.ts';
import { offline } from '../ui/Offline.ts';
import { K } from '../ui/styles.ts';
import { openWindow, type GameWindow, type WindowOptions } from '../ui/Window.ts';

/** How long a panel waits for its pictures before it draws without the late ones (speed plan, fix 2). */
const WAIT_MS = 250;

export type PanelKind = 'notebook' | 'map' | 'suspects' | 'settings';
type Busy = Phaser.Scene & { busy?: boolean };
const DRAW: Record<PanelKind, (scene: Phaser.Scene, pub: PublicContent, state: GameState, arg?: string) => void> = {
  notebook: notebook.draw, map: map.draw, suspects: suspects.draw, settings: settings.draw,
};
/** Each panel's window: its title, and a size when it is not the full window. */
const LOOK: Record<PanelKind, () => WindowOptions> = {
  notebook: () => ({ title: t('Notebook'), phoneH: 338 }), map: () => ({ title: t('Styles Court') }), suspects: () => ({ title: K > 1 ? undefined : t(TREE.title), phoneH: 356 }) /* F10: no header on a phone */, settings: settings.look,
};

/**
 * Pauses `from` (and sets its `busy`) and opens the panel on top. A panel opened while one is open replaces it; the
 * scene below and the `busy` to restore stay those of the first (so `from` is then the first paused scene, not the caller).
 */
export function openPanel(from: Phaser.Scene, kind: PanelKind, arg?: string): void {
  const panel = from.scene.get('Panel') as Panel;
  const open = panel.below;
  if (!open) {
    const below = from as Busy;
    panel.wasBusy = below.busy;
    panel.openedAt = Date.now(); // a swap keeps the first open time
    if ('busy' in below) below.busy = true;
    from.scene.pause();
  }
  panel.below = panelBelow(from.sys.settings.key, open);
  const data = { kind, arg, from: panel.below };
  if (from === panel) from.scene.restart(data); // launch() does nothing for the calling scene itself
  else if (open) from.scene.get('Panel').scene.restart(data);
  else from.scene.launch('Panel', data);
}

/** Closes the panel, gives the scene below back its `busy` as it was at the opening, and resumes it (its 'resume' event fires). */
export function closePanel(game: Phaser.Game): void {
  const panel = game.scene.getScene('Panel') as Panel;
  const key = panel.below;
  if (!key) return;
  panel.below = undefined;
  // Stopping the panel empties its input list, so the click that closed it would also reach the room below.
  panel.input.stopPropagation();
  game.scene.stop('Panel');
  shiftClock(Date.now() - panel.openedAt); // the act clock did not run while the panel was open
  const below = game.scene.getScene(key) as Busy;
  if ('busy' in below) below.busy = panel.wasBusy;
  game.scene.resume(key);
}

/** The pictures a panel of `kind` draws: faces, the map's painting, and for the notebook the core close-ups. main.ts fetches them ahead. */
export function panelPictures(pub: PublicContent, kind: PanelKind | 'all'): string[] {
  if (kind === 'settings') return [];
  const files = [faceFile('cat'), ...pub.characters.map((c) => faceFile(c.id)), ...(kind === 'map' || kind === 'all' ? [MAP_PIC] : []), ...(kind !== 'notebook' && kind !== 'all' ? [] : pub.evidence.filter((e) => e.tier === 'core')
    .flatMap((e) => [`images/evidence/${e.id}.png`, ...(e.states ?? []).flatMap((s) => (s.image ? [s.image] : []))]))];
  return [...new Set(files)].filter((f) => has(f));
}

export class Panel extends Phaser.Scene {
  /** The paused scene's key while a panel is open, and its `busy` when the first panel opened. */
  below?: string;
  wasBusy?: boolean;
  openedAt = 0;
  kind: PanelKind = 'notebook';
  arg?: string;
  /** The scene below (as `below`). */
  from = '';
  /** True while a card or prompt plays inside the panel: Close and the menu wait. */
  busy = false;
  /** The panel's window: draw functions add their content to `win.root`, inside `win.paper`. */
  win!: GameWindow;
  private run = 0;

  constructor() { super('Panel'); }

  init(data: { kind: PanelKind; arg?: string; from: string }) {
    Object.assign(this, { kind: data.kind, arg: data.arg, from: data.from, below: data.from, busy: false });
    // Anything but closePanel that stops this scene (a restart of the game, the reveal) must not leave a stale `below`.
    // A swap restarts the scene: its shutdown clears `below`, and the line above sets it again.
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.below = undefined; });
  }

  /** The pictures this panel draws that are not loaded yet: faces, the map's painting, and for the notebook the core close-ups. */
  pictures(pub: PublicContent): string[] {
    return panelPictures(pub, this.kind).filter((f) => !this.textures.exists(f));
  }

  async create(data: { kind: PanelKind; arg?: string; from: string }) {
    const run = ++this.run; // a swap restarts this scene: an older create still waiting must not draw into the new window
    // Still CREATING counts as open: with every picture loaded, nothing is awaited before the first check.
    const stale = () => run !== this.run || (!this.sys.isActive() && !this.sys.isPaused() && this.sys.settings.status !== Phaser.Scenes.CREATING);
    // The shared window (spec: Window): ×, a click on the scrim or Esc closes the panel, unless a card plays inside it.
    this.win = openWindow(this, { ...LOOK[data.kind](), canClose: () => !this.busy, onClose: () => closePanel(this.game) });
    const pub = this.registry.get('content') as PublicContent;
    const files = this.pictures(pub);
    // The content draws at once with what is loaded (speed plan, fix 2). Pictures still on the way get a short head start
    // (after the background fetch in main.ts they come from the browser cache); any still missing then redraw the panel
    // once they have all arrived, so a slow line shows the window filled at once and its pictures a moment later.
    const loading = files.length ? need(this, files) : undefined;
    const ready = loading && await Promise.race([loading.then(() => true), new Promise<false>((r) => setTimeout(() => r(false), WAIT_MS))]);
    if (stale()) return; // closed or swapped meanwhile
    if (loading && !ready) void loading.then(() => { if (!stale()) this.scene.restart(data); });
    const reply = await getState().catch(() => undefined);
    if (stale()) return;
    if (!reply) {
      offline(this);
      // Its cover, words and button (depth 20 and 21) go over the window (30), and a close button over them.
      for (const o of this.children.list.slice(-3) as Phaser.GameObjects.Rectangle[]) o.setDepth(o.depth + 20);
      closeButton(this, 1860, 60, () => closePanel(this.game)).setDepth(42);
      return;
    }
    // The notebook and Who's who show only what has played (a reply's lines wait for their turn).
    const state = data.kind === 'notebook' || data.kind === 'suspects' ? { ...reply.state, notebook: asPlayed(reply.state.notebook) } : reply.state;
    DRAW[data.kind](this, pub, state, data.arg);
  }
}

