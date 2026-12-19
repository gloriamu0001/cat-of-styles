// Documents whose handwriting is the clue, typeset in code (never generated). Centred on the container's origin.
// A torn document comes apart into strips, one per written line, as Poirot lays them out on the hearthrug.
import * as Phaser from 'phaser';
import { fontFor, getLanguage } from '../i18n.ts';
import { UI, PALETTE, SERIF } from '../ui/styles.ts';
import { handText, type Hand } from './hands.ts';

const hex = (s: string) => parseInt(s.slice(1), 16);
const PAPER = hex(PALETTE.cream);
const WIDTH = 900;
const PAD = 40;

// shortcut: system fonts stand in for real hands; Gloria judges them on the TV, and a handwriting font comes later if they read as typed.
const STYLE: Record<Hand, Phaser.Types.GameObjects.Text.TextStyle> = {
  // Alfred: a small sloping hand in violet ink.
  alfred: { fontFamily: '"Times New Roman", Times, serif', fontStyle: 'italic', color: '#4b2a6b' },
  // Emily: upright and old-fashioned, brown-black ink. The wide gaps come from handText.
  emily: { fontFamily: '"Snell Roundhand", "Apple Chancery", cursive', color: '#3a2418' },
  // Evie: square capitals, like a label.
  evie: { fontFamily: '"Courier New", Courier, monospace', fontStyle: 'bold', color: '#1f1f1f', letterSpacing: 4 },
  print: { fontFamily: SERIF, color: '#1b1b1b' },
};

/** A strip of paper with ragged long edges, centred on (0, 0). */
function strip(scene: Phaser.Scene, w: number, h: number, seed: number) {
  const g = scene.add.graphics();
  const pts: Phaser.Math.Vector2[] = [];
  const rag = (i: number) => 4 * Math.sin(seed * 7.1 + i * 2.3) + 3 * Math.sin(seed * 3.7 + i * 5.9);
  for (let i = 0; i <= 30; i++) pts.push(new Phaser.Math.Vector2(-w / 2 + (w * i) / 30, -h / 2 + rag(i)));
  for (let i = 30; i >= 0; i--) pts.push(new Phaser.Math.Vector2(-w / 2 + (w * i) / 30, h / 2 + rag(i + 40)));
  g.fillStyle(0x000000, 0.25).fillPoints(pts.map((p) => p.clone().add({ x: 4, y: 6 })), true); // soft drop shadow
  g.fillStyle(PAPER).fillPoints(pts, true);
  return g;
}

export function drawDocument(
  scene: Phaser.Scene,
  doc: { hand: Hand; text: string; torn?: boolean },
): Phaser.GameObjects.Container {
  // Chinese: the hand fonts have no Chinese characters, so the CJK font, wrapped between characters (no spaces).
  const zh = getLanguage() === 'zh' ? { fontFamily: fontFor('zh'), fontStyle: '', letterSpacing: 0 } : {};
  const style = { ...STYLE[doc.hand], ...zh, fontSize: UI.text, wordWrap: { width: WIDTH - 2 * PAD, useAdvancedWrap: 'fontFamily' in zh }, lineSpacing: 12 };
  const text = scene.add.text(0, 0, handText(doc.hand, doc.text), style).setOrigin(0.5);
  if (!doc.torn) {
    const paper = scene.add.rectangle(0, 0, WIDTH, text.height + 2 * PAD, PAPER);
    return scene.add.container(0, 0, [paper, text]);
  }
  const lines = text.getWrappedText();
  const lineH = text.height / lines.length;
  text.destroy();
  const gap = 18;
  const top = -((lines.length - 1) * (lineH + 16 + gap)) / 2;
  const strips = lines.map((line, i) => {
    const t = scene.add.text(0, 0, line.trim(), { ...style, wordWrap: undefined }).setOrigin(0.5);
    const piece = scene.add.container(6 * Math.sin(i * 1.9), top + i * (lineH + 16 + gap), [strip(scene, WIDTH, lineH + 16, i), t]);
    return piece.setRotation(0.012 * Math.sin(i * 2.7));
  });
  return scene.add.container(0, 0, strips);
}
