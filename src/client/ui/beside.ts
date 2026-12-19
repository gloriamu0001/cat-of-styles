// A click beside a card closes it (step 2.8), shared by the evidence, area, offline and act cards.
type Emitter = { on(e: string, f: () => void): unknown; off(e: string, f: () => void): unknown };

/**
 * Calls `close` on a pointer up over `dim` (the layer under a card) only when that press also began on `dim`: not the end
 * of a drag off the card, nor the click that opened the card. Every pointer up anywhere forgets the press. Returns the cleanup.
 */
export function clickBeside(input: Emitter, dim: Emitter, close: () => void): () => void {
  let pressed = false;
  const forget = () => { pressed = false; };
  dim.on('pointerdown', () => { pressed = true; });
  dim.on('pointerup', () => { if (pressed) close(); });
  input.on('pointerup', forget); // Phaser emits this after the objects' own pointerup
  input.on('pointerupoutside', forget);
  return () => { input.off('pointerup', forget); input.off('pointerupoutside', forget); };
}
