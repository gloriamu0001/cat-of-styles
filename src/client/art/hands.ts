// The handwriting habits that are clues (Global Constraints). Pure, so tests can run it without Phaser.

export type Hand = 'alfred' | 'emily' | 'evie' | 'print';

/** The text as the hand writes it. */
export function handText(hand: Hand, text: string): string {
  if (hand === 'alfred') return text.replace(/e/g, 'ɛ'); // the "Greek e", like a backwards 3
  if (hand === 'emily') return text.split(/ +/).join('   ');
  if (hand === 'evie') return text.toUpperCase();
  return text;
}
