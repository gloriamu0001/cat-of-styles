import type { PublicContent } from './content.ts';

/** A statement under a row: who said it and what, red once something known contradicts it. */
export interface TimelineStatement { id: string; who: string; text: string; clash: boolean }
/** A Timeline row: an event, its time label and one-line text, the found items that record it, and what people said. */
export interface TimelineRow { when: string; what: string; sources: string[]; said: TimelineStatement[]; clash: boolean }

/**
 * The Timeline card's rows (docs/plan/timeline-events.md), in the order of content/public/timeline.json. A row shows once
 * any opener is known: 'intro' always, an event flag (EV1, EV2) once set, else an id in the notebook. Under it, its
 * found items (sources) and the statements heard; a statement is red once any of its `clash` ids is known, and so is its row.
 */
export function timeline(pub: PublicContent, notebook: string[], flags: string[] = []): TimelineRow[] {
  const known = new Set(['intro', ...notebook, ...flags]);
  return pub.timeline.filter((ev) => ev.opens.some((id) => known.has(id))).map((ev) => {
    const said = (ev.says ?? []).filter((x) => known.has(x.id))
      .map((x) => ({ id: x.id, who: x.who, text: x.text, clash: !!x.clash?.some((id) => known.has(id)) }));
    const sources = ev.opens.filter((id) => known.has(id) && pub.evidence.some((e) => e.id === id));
    return { when: ev.when, what: ev.what, sources, said, clash: said.some((x) => x.clash) };
  });
}
