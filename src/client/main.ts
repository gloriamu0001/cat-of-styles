// The game: a 1920 by 1080 page that always fits the screen, on a canvas that fills it (Scale.EXPAND). A room's painting
// covers the whole canvas, trimmed at the edges (room/camera.ts); every other scene shows the page, centred.
import * as Phaser from 'phaser';
import { getContent } from './api.ts';
import { has, url } from './assets.ts';
import { chineseWrap } from './i18n.ts';
import { roomFiles } from './roomScreen.ts';
import { startClock } from './pace.ts';
import { pageCameras } from './room/camera.ts';
import { Case } from './scenes/Case.ts';
import { Hud } from './scenes/Hud.ts';
import { Opening } from './scenes/Opening.ts';
import { Panel, panelPictures } from './scenes/Panel.ts';
import { Reveal } from './scenes/Reveal.ts';
import { Room } from './scenes/Room.ts';
import { ROOM_DRAWN } from './scenes/roomFlow.ts';
import { Title } from './scenes/Title.ts';
import { FONT_FACES } from './ui/styles.ts';
import { duck, musicNow, musicSwitched } from './music.ts';

// Phaser measures a text when it makes it, so the fonts load first; after 3 s the game starts anyway, in Georgia.
const fonts = Promise.race([Promise.all(FONT_FACES.map((f) => document.fonts.load(f))), new Promise((ok) => setTimeout(ok, 3000))]).catch(() => undefined);
const content = await getContent();
await fonts;
// The components' test page (step 5.2): dev only, with ?uitest in the address; the build leaves it out.
const uiTest = import.meta.env.DEV && new URLSearchParams(location.search).has('uitest') ? [(await import('./scenes/UiTest.ts')).UiTest] : [];

chineseWrap(Phaser.GameObjects.Text); // "mon chat" stays on one line in Chinese
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#000000',
  scale: { mode: Phaser.Scale.EXPAND, autoCenter: Phaser.Scale.CENTER_BOTH, width: 1920, height: 1080 },
  callbacks: { preBoot: (game) => { game.registry.set('content', content); } },
  scene: uiTest.length ? uiTest : [Title, Opening, Room, Case, Panel, Reveal, Hud], // the Hud last: it draws over every scene; panels open over Case
});
pageCameras(game, ['Room'], 'Hud'); // the menu sits in the screen's top-right corner
if (import.meta.env.DEV) Object.assign(window, { __game: game, __music: musicNow, __musicDuck: duck, __musicSwitched: musicSwitched }); // for the dev-server screen scripts (tests/e2e/room.ts)
startClock(game, content);

// Room.preload waits only for the current room and its neighbours. Once the first room is drawn, every other room's
// pictures go into the browser cache, not into textures: each texture upload stalls a frame for about 100 ms (measured),
// and a later trip's preload takes them from the cache. Offline, a failed fetch is only a slower trip.
game.events.once(Phaser.Core.Events.READY, () => {
  // The HTML loading screen (index.html) goes after the first frame drawn with the title (or the test page) running.
  const first = game.scene.getScene(uiTest.length ? 'UiTest' : 'Title');
  const drawn = () => {
    if (first?.sys.isActive() === false) return;
    document.getElementById('loading')?.remove();
    game.events.off(Phaser.Core.Events.POST_RENDER, drawn);
  };
  game.events.on(Phaser.Core.Events.POST_RENDER, drawn);
  if (uiTest.length) return;
  game.scene.getScene('Room')!.events.once(ROOM_DRAWN, () => {
    // One at a time, so a slow phone line still has room for the voices (audio.ts gives up on a file after 4 s).
    // Then the panels' faces, map and close-ups, so a first Notebook or Map opens from the cache (speed plan, fix 2).
    void [...roomFiles(content, null), ...panelPictures(content, 'all')].filter((f) => has(f) && !game.textures.exists(f))
      .reduce((p, f) => p.then(() => fetch(url(f)).then((r) => r.blob())).catch(() => undefined), Promise.resolve<unknown>(undefined));
  });
});
