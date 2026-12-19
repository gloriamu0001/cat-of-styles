// The reveal (Gloria, 18 Dec 2026): Poirot tells the crime as a story, a storybook film like the intro
// (src/client/film/reveal.ts): four parts, a stop with Continue before each new part. Then the cat
// closes, then the end card: Watch again or Play again.
import * as Phaser from 'phaser';
import { startMusic, stopMusic } from '../music.ts';
import type { PublicContent } from '../../shared/content.ts';
import { revealStops, revealSteps, type RevealScript } from '../../shared/reveal.ts';
import { speakerOf } from './Opening.ts';
import { getState, loadReveal } from '../api.ts';
import { has, url } from '../assets.ts';
import { HtmlFilm, lineId } from '../film/film.ts';
import { revealSpec } from '../film/reveal.ts';
import { fontFor, getLanguage, t } from '../i18n.ts';
import { revealOrError } from '../panels/model.ts';
import { restartGame } from '../panels/settings.ts';
import { partStart, setFilmAt } from '../prefs.ts';
import { button } from '../ui/Button.ts';
import { playCues } from '../ui/CuePlayer.ts';
import { hex, PALETTE, px, TEXT, TITLE_SERIF } from '../ui/styles.ts';

const BACK = 0x15100d; // the board's page behind the reveal

/** Loads the reveal file only now (it is not in the game bundle), plays the film, then the cat's closing line. */
export class Reveal extends Phaser.Scene {
  /** The part on screen (for tests and screenshots): an index into the script's blocks; -1 before the first line. */
  step = -1;
  /** The film playing (the e2e scripts read its cue). */
  film?: HtmlFilm;
  private run = 0;

  constructor() { super('Reveal'); }

  async create(data?: { from?: number }) {
    this.step = -1;
    const run = ++this.run;
    // A restart (Settings) stops this scene mid-reveal; a second start makes the first run stale.
    const alive = () => run === this.run && (this.sys.isActive() || this.sys.isPaused());
    this.add.rectangle(-1920, -1080, 3 * 1920, 3 * 1080, BACK).setOrigin(0);
    const pub = this.registry.get('content') as PublicContent;
    const { state } = await getState();
    let script: RevealScript | undefined;
    const cues = await revealOrError(async () => (script = await loadReveal()), state);
    if (!alive()) return;
    if (!cues || !script) {
      startMusic();
      this.add.text(960, 460, t('The reveal could not load. Check the connection and try again.'), {
        fontFamily: fontFor(getLanguage()), fontSize: px(17), color: PALETTE.paper, align: 'center', wordWrap: { width: 1400, useAdvancedWrap: true },
      }).setOrigin(0.5);
      button(this, 960, 640, t('Back'), () => this.scene.start('Room'));
      return;
    }
    // The reveal's media are outside the asset manifest: its own file list says what exists, under reveal/.
    const files = script.files;
    const exists = (f: string) => files.includes(f) || has(f);
    const steps = revealSteps(script, cues);
    stopMusic(); // the film brings its own Satie
    const stops = revealStops(script, cues);
    const film = this.film = new HtmlFilm(cues.map((cue) => ({ id: lineId(cue), cue, speaker: speakerOf(pub, cue).name })),
      revealSpec({ url, exists }, stops));
    film.onLine = (i) => setFilmAt('reveal', partStart(stops, i)); // a reload mid-reveal goes on from this part
    const pause = () => film.setPaused(true), resume = () => film.setPaused(false);
    const watch = this.time.addEvent({ delay: 250, loop: true, callback: () => { if (film.index >= 0) this.step = steps[film.index]?.step ?? this.step; } });
    this.events.on(Phaser.Scenes.Events.PAUSE, pause).on(Phaser.Scenes.Events.RESUME, resume);
    const done = () => { watch.remove(); this.events.off(Phaser.Scenes.Events.PAUSE, pause).off(Phaser.Scenes.Events.RESUME, resume); film.remove(); };
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => { this.run++; done(); });
    await film.play(Math.min(Math.max(0, data?.from ?? 0), cues.length - 1)); // to its last line, or Skip
    if (!alive()) return;
    setFilmAt('reveal', undefined);
    this.events.off(Phaser.Scenes.Events.SHUTDOWN);
    done();
    startMusic(); // the game's own music again, under the cat's closing line
    if (alive()) await playCues(this, pub, pub.cues.end ?? []);
    if (!alive()) return;
    // The end card (blind run, 2026-12-19): the title's own style, a gilt rule, then Play again; not a bare black page.
    this.add.text(960, 330, t('The End'), { fontFamily: TITLE_SERIF, fontSize: TEXT.title * 2, color: PALETTE.ivory, align: 'center' }).setOrigin(0.5);
    this.add.rectangle(960, 440, 360, 2, hex(PALETTE.gilt));
    this.add.text(960, 490, t('The Cat of Styles'), { fontFamily: TITLE_SERIF, fontStyle: 'italic', fontSize: TEXT.body, color: PALETTE.giltLight, align: 'center' }).setOrigin(0.5);
    // Watch again (Gloria, 19 Dec 2026): the reveal from its first part; Play again starts a new night.
    const again = button(this, 0, 620, t('Watch again'), () => this.scene.restart({ from: 0 }), { kind: 'secondary', width: px(150) });
    const play = button(this, 0, 620, t('Play again'), () => restartGame(), { kind: 'primary', width: px(150) });
    const w = [again, play].map((b) => b.getBounds().width - 2 * px(3)), gap = px(16);
    again.setX(960 - (w[0] + w[1] + gap) / 2 + w[0] / 2);
    play.setX(960 + (w[0] + w[1] + gap) / 2 - w[1] / 2);
  }
}
