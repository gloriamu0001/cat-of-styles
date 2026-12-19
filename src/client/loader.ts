import * as Phaser from 'phaser';
import { has, url } from './assets.ts';

/**
 * Loads the pictures `files` as textures in `scene` and resolves once each has loaded or failed, or the scene shuts down.
 * Files that are missing from the build, or already textures, are skipped. Unlike waiting for the loader's COMPLETE, it
 * waits only for its own files, not for whatever else the scene's loader holds (speed plan, C1). A file another caller
 * queued already is not queued twice; its arrival still counts here. A file that another scene's loader brings first
 * counts too (the texture manager says so): this loader then drops its own copy of the key and never reports it.
 */
export function need(scene: Phaser.Scene, files: readonly (string | undefined)[]): Promise<void> {
  const want = new Set(files.filter((f): f is string => !!f && has(f) && !scene.textures.exists(f)));
  if (!want.size) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const load = scene.load;
    const finish = () => {
      load.off(Phaser.Loader.Events.FILE_COMPLETE, arrived);
      load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, failed);
      scene.textures.off(Phaser.Textures.Events.ADD, arrived);
      scene.events.off(Phaser.Scenes.Events.SHUTDOWN, finish);
      resolve();
    };
    const gone = (key: string) => { if (want.delete(key) && !want.size) finish(); };
    const arrived = (key: string) => gone(key);
    const failed = (file: Phaser.Loader.File) => gone(file.key);
    load.on(Phaser.Loader.Events.FILE_COMPLETE, arrived);
    load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, failed);
    scene.textures.on(Phaser.Textures.Events.ADD, arrived);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, finish); // a stopped loader may never answer
    for (const f of want) load.image(f, url(f)); // the loader skips a key it holds already
    load.start();
  });
}
