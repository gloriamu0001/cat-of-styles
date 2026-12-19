// Stage 8, decision 14: the quick instructions. Four steps with arrows to real controls, a click goes on, Skip ends them
// all, shown once (Settings can ask again), and nothing is left over the room once they end (the first-tap bug of lane L1).
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ Scenes: { Events: { SHUTDOWN: 'shutdown' } } }));
let skip = () => {};
vi.mock('../src/client/ui/icons.ts', () => ({ skipButton: (_s: unknown, go: () => void) => { skip = go; return stub('skip'); } }));

const kill = (o: any) => { o.destroyed = true; o.kids?.forEach(kill); };
function stub(kind: string, text = '', kids: any[] = []): any {
  const o: any = { kind, text, width: text.length * 10, height: text ? 30 : 0, destroyed: false, handlers: {} as Record<string, () => void>, kids: [...kids] };
  const p: any = new Proxy(o, {
    get: (t, k) => {
      if (k in t) return t[k];
      if (k === 'destroy') return () => kill(t);
      if (k === 'on') return (name: string, fn: () => void) => { t.handlers[name] = fn; return p; };
      if (k === 'add') return (xs: any) => { t.kids.push(...[xs].flat()); return p; };
      if (k === 'removeAll') return () => { t.kids.forEach(kill); t.kids = []; return p; };
      return () => p;
    },
  });
  return p;
}

function fakeScene() {
  const made: any[] = [];
  const keep = (o: any) => { made.push(o); return o; };
  const scene: any = {
    busy: false,
    scene: { get: () => undefined },
    sys: { isActive: () => true },
    add: {
      container: (_x: number, _y: number, kids: any[] = []) => keep(stub('container', '', kids)), zone: () => keep(stub('zone')), text: (_x: number, _y: number, s: string) => keep(stub('text', s)),
      image: () => keep(stub('image')), graphics: () => keep(stub('graphics')),
    },
    textures: { exists: () => true },
    input: { keyboard: { on: () => undefined, off: () => undefined } },
    events: { once: () => undefined, off: () => undefined },
  };
  const texts = () => made.filter((o) => o.kind === 'text' && !o.destroyed).map((o) => o.text);
  const zone = () => made.find((o) => o.kind === 'zone');
  return { scene, made, texts, zone };
}

const STEPS = [1, 2, 3, 4].map((n) => ({ text: `Step ${n}`, at: { x: 200 * n, y: 300, w: 80, h: 40 } }));
let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  (globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)) };
  vi.resetModules();
});
const load = () => import('../src/client/ui/Steps.ts');

describe('the steps overlay', () => {
  it('a click goes on, one step at a time, and the room is busy only while they show', async () => {
    const { showSteps } = await load();
    const f = fakeScene();
    let ended = false;
    void showSteps(f.scene, STEPS).then(() => { ended = true; });
    expect(f.scene.busy).toBe(true);
    expect(f.texts()).toEqual(['Step 1', '1 of 4']);
    f.zone().handlers.pointerup();
    expect(f.texts()).toEqual(['Step 2', '2 of 4']);
    for (let i = 0; i < 3; i++) f.zone().handlers.pointerup();
    await new Promise((r) => setTimeout(r, 0));
    expect(ended).toBe(true);
    expect(f.scene.busy).toBe(false);
    expect(f.zone().destroyed).toBe(true); // no invisible layer left over the free room
    expect(f.made.filter((o) => o.kind === 'container').every((o) => o.destroyed)).toBe(true);
  });

  it('Skip ends them all at once', async () => {
    const { showSteps } = await load();
    const f = fakeScene();
    const done = showSteps(f.scene, STEPS);
    skip();
    await done;
    expect(f.scene.busy).toBe(false);
    expect(f.zone().destroyed).toBe(true);
  });

  it('shows once; "Show the steps again" forgets the flag and asks the room for them', async () => {
    const { showSteps, showStepsAgain, STEPS_AGAIN } = await load();
    const first = fakeScene();
    void showSteps(first.scene, STEPS);
    skip();
    const again = fakeScene();
    await showSteps(again.scene, STEPS);
    expect(again.made).toEqual([]); // nothing drawn the second time
    const emit = vi.fn();
    showStepsAgain({ events: { emit } } as never);
    expect(emit).toHaveBeenCalledWith(STEPS_AGAIN);
    vi.resetModules();
    const third = fakeScene();
    void (await load()).showSteps(third.scene, STEPS);
    expect(third.texts()).toEqual(['Step 1', '1 of 4']);
  });

  it('a forced run shows them even when already seen', async () => {
    const { showSteps } = await load();
    void showSteps(fakeScene().scene, STEPS);
    skip();
    const f = fakeScene();
    void showSteps(f.scene, STEPS, { force: true });
    expect(f.texts()[0]).toBe('Step 1');
  });
});

describe('where a step card and its arrow go', () => {
  it('below a target in the top half, above one in the bottom half, the arrow from the card to the target', async () => {
    const { stepLayout } = await load();
    const top = stepLayout({ x: 1700, y: 30, w: 150, h: 50 }, 400, 120); // the menu, top right
    expect(top.card.y).toBeGreaterThan(80);
    expect(top.card.x + 400).toBeLessThanOrEqual(1920 - 24); // kept inside the page
    expect(top.from.y).toBe(top.card.y);
    expect(top.to.y).toBeGreaterThan(80);
    expect(top.to.y).toBeLessThan(top.from.y);
    const low = stepLayout({ x: 900, y: 800 }, 400, 120); // a spot on the floor
    expect(low.card.y + 120).toBeLessThanOrEqual(800);
    expect(low.from.y).toBe(low.card.y + 120);
    expect(low.to.y).toBeGreaterThan(low.from.y);
    expect(low.to.x).toBe(900);
  });
  it('a card near an edge stays on the page and its arrow still starts on the card', async () => {
    const { stepLayout } = await load();
    const l = stepLayout({ x: 5, y: 1000 }, 400, 120);
    expect(l.card.x).toBe(24);
    expect(l.from.x).toBeGreaterThanOrEqual(l.card.x);
    expect(l.from.x).toBeLessThanOrEqual(l.card.x + 400);
  });
});
