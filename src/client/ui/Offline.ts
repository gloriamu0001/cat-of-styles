import type * as Phaser from 'phaser';
import { fontFor, getLanguage, t } from '../i18n.ts';
import { button } from './Button.ts';
import { UI, PALETTE } from './styles.ts';

/** The game could not load what it needs: a short message over the scene, and "Try again", which draws the scene afresh. */
export function offline(scene: Phaser.Scene) {
  scene.add.rectangle(-1920, -1080, 3 * 1920, 3 * 1080, 0x000000, 0.75).setOrigin(0).setInteractive().setDepth(20); // covers buttons that cannot work now
  scene.add.text(960, 500, t('The game could not load. Check the connection and try again.'), {
    fontFamily: fontFor(getLanguage()), fontSize: UI.text, color: PALETTE.cream, align: 'center', lineSpacing: 12, wordWrap: { width: 1400, useAdvancedWrap: true },
  }).setOrigin(0.5).setDepth(21);
  button(scene, 960, 660, t('Try again'), () => scene.scene.restart()).setDepth(21);
}
