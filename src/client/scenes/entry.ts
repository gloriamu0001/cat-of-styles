import type * as Phaser from 'phaser';
import type { PublicContent } from '../../shared/content.ts';
import { lineCues, sceneCues } from '../../shared/cues.ts';
import type { Reply } from '../api.ts';
import { cardContent } from '../cueRun.ts';
import { Card, evidenceCard } from '../ui/Card.ts';
import { playCues } from '../ui/CuePlayer.ts';
import { played } from '../panels/notebookModel.ts';

// How one notebook entry plays (an item's card, a line, a scene, an area), apart from Room.ts so the card lane owns it.
/**
 * One notebook entry: an item's card at once (its document behind "Read the paper"); on a find (after Poirot's
 * `before:<id>` cues, if any) the cat's first line plays over it as the standard subtitle, voiced, and closing the card
 * stops it (decision D7); a line or an overheard scene as cues; an area's full card. A first find then plays its `after:<id>`
 * cues, if any.
 */
export async function entry(scene: Phaser.Scene, pub: PublicContent, out: Reply, id: string, opts: { replay?: boolean } = {}) {
  played(id); // from now on in the notebook
  // A Poirot moment (E17, the desks, Evie's letter): first he says what he is doing and why, then the card.
  if (out.added.includes(id) && pub.cues['before:' + id]) await playCues(scene, pub, pub.cues['before:' + id]);
  if (pub.evidence.some((x) => x.id === id)) {
    const line = cardContent(pub, out.state, id, opts.replay).cues[0];
    const card = evidenceCard(scene, pub, out.state, id, { subtitle: !!line });
    if (line) await playCues(scene, pub, [line], { covered: true, until: card }); // nothing waits for it: the card stays
    await card;
  } else if (pub.lines.some((x) => x.id === id)) await playCues(scene, pub, lineCues(pub, id));
  else if (pub.scenes.some((x) => x.id === id)) await playCues(scene, pub, sceneCues(pub, id));
  else {
    const area = pub.areas.find((a) => a.id === id);
    if (area) await new Card(scene).show(area.name, area.text);
  }
  if (out.added.includes(id) && pub.cues['after:' + id]) await playCues(scene, pub, pub.cues['after:' + id]);
}
