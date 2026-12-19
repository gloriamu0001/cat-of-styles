import { describe, expect, it } from 'vitest';
import { handText } from '../src/client/art/hands.ts';

describe('document hands', () => {
  it('Alfred writes every small e as ɛ, and leaves capitals alone', () => {
    expect(handText('alfred', 'Everyone here need not fear')).toBe('Evɛryonɛ hɛrɛ nɛɛd not fɛar');
  });

  it('Emily leaves wide gaps between words', () => {
    expect(handText('emily', 'my dear  boy')).toBe('my   dear   boy');
  });

  it('Evie writes in square capitals', () => {
    expect(handText('evie', 'Seeds: sweet peas')).toBe('SEEDS: SWEET PEAS');
  });

  it('the print hand keeps the text as it is', () => {
    expect(handText('print', 'One dose at bedtime.')).toBe('One dose at bedtime.');
  });
});
