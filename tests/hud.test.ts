import { beforeEach, describe, expect, it, vi } from 'vitest';

// Panel.ts extends Phaser.Scene; Node has no Phaser, and the rules under test need none of it.
vi.mock('phaser', () => ({ Scene: class {}, Scenes: { Events: { SHUTDOWN: 'shutdown', RESUME: 'resume' } }, Loader: { Events: { COMPLETE: 'complete' } } }));
import { BELOW_BAR, CARD, CLOSE, HUD_BAR, PLATE, PLATE_LINE, PLATE_PAD, SHEET } from '../src/client/panels/layout.ts';
import { afterLanguage, heardBy, hintCue, menuEnabled, mapTrip, met, notebookPeople, notebookSlots, panelBelow, solveGreyed, revealOrError } from '../src/client/panels/model.ts';
import { ROOMS, type Box } from '../src/client/rooms.ts';
import { MIN } from '../src/client/ui/styles.ts';
import { newGame, nextHint } from '../src/shared/engine.ts';
import { revealCues, type RevealScript } from '../src/shared/reveal.ts';
import { loadContent } from '../src/shared/validate.ts';

const store = new Map<string, string>();
beforeEach(() => {
  (globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)) };
});

const { pub } = loadContent();
const s0 = newGame(pub, 0);
const over = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe('menu bar and panels', () => {
  it('menu buttons follow the scene below', () => {
    expect(menuEnabled('Room', false, 'map')).toBe(true);
    expect(menuEnabled('Room', true, 'notebook')).toBe(true); // a card is up: the panel pauses it
    expect(menuEnabled('Room', true, 'hint')).toBe(false);
    expect(menuEnabled('Room', false, 'reveal')).toBe(true);
    expect(menuEnabled('Panel', false, 'suspects')).toBe(true); // a second press swaps panels
    expect(menuEnabled('Panel', true, 'suspects')).toBe(false); // a card plays inside the panel
    expect(menuEnabled('Panel', false, 'hint')).toBe(false);
    expect(menuEnabled('Reveal', undefined, 'notebook')).toBe(true);
    expect(menuEnabled('Reveal', undefined, 'reveal')).toBe(false);
    expect(menuEnabled('Title', undefined, 'settings')).toBe(true);
    expect(menuEnabled('Title', undefined, 'map')).toBe(false);
    expect(menuEnabled('Opening', undefined, 'notebook')).toBe(false);
    expect(menuEnabled(undefined, undefined, 'map')).toBe(false);
    // Over a panel, a button also has to work on the paused scene below it.
    expect(menuEnabled('Panel', false, 'map', 'Room')).toBe(true);
    expect(menuEnabled('Panel', false, 'map', 'Title')).toBe(false);
    expect(menuEnabled('Panel', false, 'settings', 'Title')).toBe(true);
    expect(menuEnabled('Panel', false, 'notebook', 'Opening')).toBe(false);
  });
  it('a panel opened from a panel keeps the scene below', () => {
    expect(panelBelow('Room', undefined)).toBe('Room');
    expect(panelBelow('Panel', 'Room')).toBe('Room');
    expect(panelBelow('Panel', 'Opening')).toBe('Opening');
  });
  it('a room click on the Map always means a trip from a room: now when it is free, after the list or scene when busy (spec 7.3)', () => {
    expect(mapTrip('Room', false)).toBe('now');
    expect(mapTrip('Room', undefined)).toBe('now');
    expect(mapTrip('Room', true)).toBeUndefined(); // over a list or scene: for looking only
    expect(mapTrip('Opening', false)).toBeUndefined(); // the opening's own map: for looking only
    expect(mapTrip('Reveal', true)).toBeUndefined();
  });
  it('the menu covers no hotspot', () => {
    for (const [area, l] of Object.entries(ROOMS)) for (const h of l.hotspots) expect(over(HUD_BAR, h), `${area} ${h.item}`).toBe(false);
  });
  it('Close sits under the bar and its labels, beside the sheet', () => {
    expect(over(CLOSE, { x: HUD_BAR.x, y: 0, w: HUD_BAR.w, h: 190 })).toBe(false);
    expect(CLOSE.w >= MIN.touch && CLOSE.x + CLOSE.w <= 1920).toBe(true);
    expect(over(SHEET, CLOSE) || over(SHEET, HUD_BAR)).toBe(false);
  });
  it('every sheet, card and Close lies below the bar and its labels, so the bar covers none of it', () => {
    const labels = { x: HUD_BAR.x, y: 0, w: HUD_BAR.w, h: 190 }; // the labels hang below the bar to y 190
    for (const b of [SHEET, CARD, CLOSE]) {
      expect(b.y).toBeGreaterThanOrEqual(BELOW_BAR);
      expect(over(b, labels)).toBe(false);
    }
    expect(BELOW_BAR).toBeGreaterThanOrEqual(190);
    expect(over(CARD, CLOSE)).toBe(false);
    expect(CARD.y + CARD.h).toBeLessThanOrEqual(880); // above the cat's two-line bubble at the bottom
  });
  it('the name plate covers no hotspot and stays clear of the menu bar', () => {
    expect(over(PLATE, HUD_BAR)).toBe(false);
    for (const [area, l] of Object.entries(ROOMS)) {
      const name = pub.areas.find((a) => a.id === area)!.name;
      // The height drawn: the name's lines (a long English name wraps to two) and the padding above and below.
      const plate = { ...PLATE, h: (name.length > 24 ? 2 : 1) * PLATE_LINE + 2 * PLATE_PAD };
      for (const h of l.hotspots) expect(over(plate, h), `${area} ${h.item}`).toBe(false);
    }
  });
  it('a language switch redraws Case in place, so the Verdict is not asked again', () => {
    expect(afterLanguage('Case', false)).toBe('redraw');
    expect(afterLanguage('Case', true)).toBe('redraw');
    expect(afterLanguage('Room', false)).toBe('restart');
    expect(afterLanguage('Room', true)).toBeUndefined();
    expect(afterLanguage('Reveal', false)).toBeUndefined();
  });
  it('Solve is greyed before act 4 only', () => {
    expect([1, 2, 3, 4].map((act) => solveGreyed({ ...s0, act }))).toEqual([true, true, true, false]);
  });
  it('Hint: the stuck point first; with nothing stuck, Poirot says to go on', () => {
    const h = nextHint(pub, s0, 0)!;
    expect(hintCue(pub, s0)).toMatchObject({ kind: 'speech', speaker: 'poirot', id: `${h.id}-soft`, text: pub.hints.find((x) => x.id === h.id)!.soft, wait: true });
    expect(hintCue({ ...pub, hints: [] }, s0)).toMatchObject({ id: 'hint-none', text: 'Continue, mon chat. You are doing well.' });
  });
  it('a failed reveal load gives no cues', async () => {
    expect(await revealOrError(() => Promise.reject(new Error('offline')), s0)).toBeUndefined();
    const script: RevealScript = { fallback: [{ kind: 'speech', id: 'end-fallback-1', speaker: 'poirot', text: 'f' }], blocks: [{ name: 'reveal.poison', cues: [{ kind: 'speech', id: 'x', speaker: 'poirot', text: 'x' }] }], files: [] };
    expect(await revealOrError(async () => script, s0)).toEqual(revealCues(script, s0));
  });
  it('a notebook slot per core item', () => {
    const core = pub.evidence.filter((e) => e.tier === 'core').map((e) => e.id);
    const slots = notebookSlots(pub, { ...s0, notebook: ['E36', 'JC1', 'E01'] });
    expect(slots.map((x) => x.id)).toEqual(core);
    expect(slots).toHaveLength(23); // 20, and Mary's night visit (E08, E32, E41) since stage 8
    expect(slots.filter((x) => x.image).map((x) => x.id)).toEqual(['E01', 'E36']);
    expect(slots.find((x) => x.id === 'E01')!.image).toMatch(/^images\//);
    expect(slots.filter((x) => x.newest).map((x) => x.id)).toEqual(['E01']);
    expect(notebookSlots(pub, s0).some((x) => x.image || x.newest)).toBe(false);
  });
  it('a slot is found or not: no "found, unread" mark ("the cat reads", 2026-12-18)', () => {
    for (const slot of notebookSlots(pub, { ...s0, notebook: ['E01', 'E36'] })) expect(Object.keys(slot).sort()).not.toContain('unread');
  });
  it('a person is met once a line or a scene with them is heard', () => {
    expect(notebookPeople(pub)).toHaveLength(11);
    expect(notebookPeople(pub)).not.toContain('emily');
    expect(notebookPeople(pub).filter((id) => met(pub, s0, id))).toEqual([]);
    expect(met(pub, { ...s0, notebook: ['JC1'] }, 'john')).toBe(true);
    const s3 = { ...s0, notebook: ['S3'] };
    expect([met(pub, s3, 'mary'), met(pub, s3, 'bauerstein'), met(pub, s3, 'john')]).toEqual([true, true, false]);
  });
  it("a person's page lists their heard lines in finding order", () => {
    expect(heardBy(pub, { ...s0, notebook: ['DO5', 'JC1', 'DO3'] }, 'dorcas').map((l) => l.id)).toEqual(['DO5', 'DO3']);
  });
  it('panel pauses the scene below', async () => {
    const { closePanel, openPanel, Panel } = await import('../src/client/scenes/Panel.ts');
    const calls: string[] = [];
    const panel = new Panel() as any;
    Object.assign(panel, { input: { stopPropagation: () => calls.push('stop the click') }, sys: { settings: { key: 'Panel' } }, scene: { get: () => panel, restart: (d: any) => calls.push(`restart ${d.kind} over ${d.from}`) } });
    const room: any = {
      busy: false, sys: { settings: { key: 'Room' } },
      scene: { get: () => panel, pause: () => calls.push('pause Room'), launch: (k: string, d: any) => calls.push(`launch ${k} ${d.kind} over ${d.from}`) },
    };
    const game: any = { scene: { getScene: (k: string) => (k === 'Panel' ? panel : room), stop: (k: string) => calls.push(`stop ${k}`), resume: (k: string) => calls.push(`resume ${k}`) } };

    openPanel(room, 'map');
    expect(room.busy).toBe(true); // nothing below reacts to a click
    openPanel(panel, 'suspects'); // a second panel replaces the first: no second pause
    closePanel(game);
    expect(room.busy).toBe(false);
    expect(calls).toEqual(['pause Room', 'launch Panel map over Room', 'restart suspects over Room', 'stop the click', 'stop Panel', 'resume Room']); // the closing click never reaches the room

    room.busy = true; // a card is up: it stays modal after the panel closes
    openPanel(room, 'notebook');
    closePanel(game);
    expect(room.busy).toBe(true);
    closePanel(game); // a second close does nothing
    expect(calls.filter((c) => c === 'resume Room')).toHaveLength(2);
  });
});
