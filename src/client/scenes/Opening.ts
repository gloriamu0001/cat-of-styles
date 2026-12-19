import * as Phaser from 'phaser';
import type { Cue, PublicContent } from '../../shared/content.ts';
import { HtmlFilm, lineId } from '../film/film.ts';
import { INTRO, INTRO_PARTS } from '../film/shots.ts';
import { partStart, setFilmAt } from '../prefs.ts';
import { t } from '../i18n.ts';
import { backdrop } from './Title.ts';

/** The subtitle's speaker for a cue: the narrator cat, a named person, or nobody (titles, sounds). No portraits in the intro (Gloria). */
export function speakerOf(pub: PublicContent, cue: Cue): { name?: string } {
  if (cue.kind === 'cat') return { name: pub.intro.catName };
  if (cue.kind !== 'speech' || !cue.speaker) return {};
  return { name: pub.characters.find((c) => c.id === cue.speaker)?.name ?? cue.speaker };
}

/** A cue's words as the subtitle shows them: a sound in square brackets; a stage direction as it is, no brackets (decision 8). */
export const shown = (cue: Cue, piece: string): string => (cue.kind === 'sound' ? `[${piece}]` : piece);

/** What the Room plays after the film: the live part (`intro:live`), or nothing when Skip ended the intro (the same end state). */
export type IntroEnd = 'live' | 'skipped';

/**
 * The intro remake (Gloria's plan, 18 Dec 2026): the film `intro:film` (scenes 1 to 7b), then the Room, which plays
 * `intro:live` (7c to 9g) in the passage A09 and then the quick steps. The film is an HTML page over the game
 * (src/client/film/film.ts: the shots Gloria directed, people laid on the pictures, Satie under it). Every line is a
 * subtitle, at most two lines a page, without portraits. A click or tap, Space or an arrow key goes on; Skip (bottom
 * right) or Enter skips the whole intro, the live part too. The saved night exists before this scene starts, so a
 * refresh and "Continue" go to the room.
 */
export class Opening extends Phaser.Scene {
  constructor() { super('Opening'); }

  /** Bumped at every start and shutdown, so a stopped or restarted run never goes on over the next scene. */
  private run = 0;
  /** The film playing (the e2e scripts read its cue). */
  film?: HtmlFilm;

  async create(data?: { from?: number }) {
    const run = ++this.run;
    backdrop(this);
    const pub = this.registry.get('content') as PublicContent;
    const cues = pub.cues['intro:film'] ?? [];
    const lines = cues.map((cue) => ({ id: lineId(cue), cue, speaker: speakerOf(pub, cue).name }));
    // The parts' stops, by place in the film; a reload goes on from the start of the part it was in.
    const stops: Record<number, string> = {};
    lines.forEach((l, i) => { if (INTRO_PARTS[l.id]) stops[i] = INTRO_PARTS[l.id]; });
    const from = Math.min(Math.max(0, data?.from ?? 0), Math.max(0, lines.length - 1));
    const film = this.film = new HtmlFilm(lines, { ...INTRO, stops });
    film.onLine = (i) => setFilmAt('intro', partStart(stops, i));
    // A panel pausing the scene holds the film too; the scene going away takes the page with it.
    const pause = () => film.setPaused(true), resume = () => film.setPaused(false);
    this.events.on(Phaser.Scenes.Events.PAUSE, pause).on(Phaser.Scenes.Events.RESUME, resume);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.run++;
      this.events.off(Phaser.Scenes.Events.PAUSE, pause).off(Phaser.Scenes.Events.RESUME, resume);
      film.remove();
    });
    const end = await film.play(from); // ends at its last line or on Skip
    if (run !== this.run) return;
    // At the end (Gloria, 19 Dec 2026): Watch again, or go on into the house. Skip goes straight on.
    if (end === 'done' && (await film.choose(t('The Cat of Styles'), [t('Watch again'), t('Start playing')])) === 0) {
      if (run === this.run) { setFilmAt('intro', 0); this.scene.restart({ from: 0 }); }
      return;
    }
    if (run !== this.run) return;
    setFilmAt('intro', undefined);
    this.scene.start('Room', { intro: (end === 'done' ? 'live' : 'skipped') satisfies IntroEnd }); // no act screen (round 9, D1)
  }
}
