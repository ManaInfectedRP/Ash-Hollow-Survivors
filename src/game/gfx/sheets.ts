import Phaser from 'phaser';

/** the run and idle animations of a player sheet (made once for the whole game) */
export function ensureAnims(scene: Phaser.Scene, key: string) {
  const a = scene.anims;
  if (!a.exists(`${key}-run`)) a.create({ key: `${key}-run`, frames: a.generateFrameNames(key, { prefix: 'run', start: 0, end: 3 }), frameRate: 10, repeat: -1 });
  if (!a.exists(`${key}-idle`)) a.create({ key: `${key}-idle`, frames: a.generateFrameNames(key, { prefix: 'idle', start: 0, end: 1 }), frameRate: 2.5, repeat: -1 });
}

/** queue a sheet (an outfit, a weapon skin) on the scene's loader, if it isn't loaded yet */
export function queueSheet(scene: Phaser.Scene, key: string) {
  if (!scene.textures.exists(key)) scene.load.atlas(key, `assets/sprites/${key}.png`, `assets/sprites/${key}.json`);
}

/**
 * load a sheet now (mid-run: an outfit or weapon changed from the pause menu), then call `done`.
 * Player sheets (`anims`) get their run and idle animations.
 */
export function loadSheet(scene: Phaser.Scene, key: string, done: () => void, anims = true) {
  if (scene.textures.exists(key)) {
    if (anims) ensureAnims(scene, key);
    done();
    return;
  }
  queueSheet(scene, key);
  scene.load.once(`filecomplete-atlasjson-${key}`, () => {
    if (anims) ensureAnims(scene, key);
    done();
  });
  scene.load.start();
}
