// The menu, on top of every scene after the title (spec: Menu; boards Menu, Main). Owner: lane D.
import * as Phaser from 'phaser';
import type { PublicContent } from '../../shared/content.ts';
import { lineCues } from '../../shared/cues.ts';
import { missingLink, solveOpen } from '../../shared/engine.ts';
import { latestState } from '../api.ts';
import { hintGlow } from '../glow.ts';
import { t } from '../i18n.ts';
import { HUD_ORDER, type HudButton } from '../panels/layout.ts';
import { menuEnabled, solveGreyed } from '../panels/model.ts';
import { askPoirot } from '../ui/Hint.ts';
import { playCues } from '../ui/CuePlayer.ts';
import { menu, MENU_ICONS } from '../ui/Menu.ts';
import { findDot, findsSeen } from '../room/found.ts';
import { openCase } from './Case.ts';
import { closePanel, openPanel, type Panel, type PanelKind } from './Panel.ts';

type Busy = Phaser.Scene & { busy?: boolean };

/** Launched by Title after its start tap; last in the scene list, so it draws over every scene, panels included. */
export class Hud extends Phaser.Scene {
  constructor() { super('Hud'); }
  /** Where Solve last played Poirot's missing-link warning (PO9-wait): area and notebook size. */
  private warnedAt: string | undefined;

  /** The topmost running scene below the menu (a paused scene is not running). */
  top(): Busy | undefined {
    return this.game.scene.getScenes(true, true).find((s) => s !== this) as Busy | undefined;
  }

  /** Whether a button works now, over the scene on top. */
  enabled(b: HudButton): boolean {
    const top = this.top();
    const key = top?.sys.settings.key;
    const s = latestState();
    return menuEnabled(key, top?.busy, b, key === 'Panel' ? (top as Panel).below : undefined)
      && (b !== 'reveal' || (!!s && !solveGreyed(s))); // Solve: greyed until act 4
  }

  /** The item whose window is open: the panel's, or Solve over Make your case. */
  active(): HudButton | undefined {
    const top = this.top();
    const key = top?.sys.settings.key;
    return key === 'Panel' ? (top as Panel).kind : key === 'Case' ? 'reveal' : undefined;
  }

  create() {
    const labels: Record<HudButton, string> = {
      notebook: t('Notebook'), map: t('Map'), suspects: t('Characters'), hint: t('Hint'), reveal: t('Solve'), settings: t('Settings'),
    };
    menu(this, {
      items: HUD_ORDER.map((b) => ({ id: b, label: labels[b], icon: MENU_ICONS[b === 'reveal' ? 'solve' : b] })),
      enabled: (id) => this.enabled(id as HudButton),
      active: () => this.active(),
      badge: () => findDot(), // a new find not yet seen in the notebook (5.4); no sound
      glow: (id) => id === 'hint' && hintGlow(), // 3 minutes with no new find (stage 8): Hint glows, nothing is said
      onPick: (id) => this.press(id as HudButton),
    });
  }

  /**
   * Solve: Make your case. From act 4 the button works; until Solve is open (review fix M2, D3: the torn letter E17),
   * Poirot says one link is still missing (PO9-wait) and the case stays shut. Once per place and notebook size.
   */
  async solve(top: Busy) {
    const s = latestState(), pub = this.registry.get('content') as PublicContent;
    if (s && !solveOpen(s)) {
      const at = `${s.area}|${s.notebook.length}`;
      const line = missingLink(pub, s);
      if (line && !top.busy && top.sys.settings.key === 'Room' && at !== this.warnedAt) {
        this.warnedAt = at; // once until the cat moves or finds something new
        top.busy = true;
        try { await playCues(top, pub, lineCues(pub, line)); } finally { top.busy = false; }
      }
      return;
    }
    openCase(top);
  }

  /** A button press, on the scene below the menu (never the Hud itself). */
  press(b: HudButton) {
    const top = this.top();
    if (!top || !this.enabled(b)) return;
    if (b === 'hint') return void askPoirot(top);
    if (b === 'reveal') return void this.solve(top);
    if (b === 'notebook') findsSeen();
    const kind = b as PanelKind;
    if (top.sys.settings.key === 'Panel' && (top as Panel).kind === kind) closePanel(this.game);
    else openPanel(top, kind);
  }
}
