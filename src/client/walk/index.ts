// Walk data for every room, keyed by area id. A room without an entry keeps the click-only room screen.
import type { Room } from '../movement.ts';
import { A01_WALK } from './A01.ts';
import { A02_WALK } from './A02.ts';
import { A03_WALK } from './A03.ts';
import { A04_WALK } from './A04.ts';
import { A05_WALK } from './A05.ts';
import { A06_WALK } from './A06.ts';
import { A07_WALK } from './A07.ts';
import { A08_WALK } from './A08.ts';
import { A09_WALK } from './A09.ts';
import { A10_WALK } from './A10.ts';

export const WALKS: Record<string, Room> = {
  A01: A01_WALK, A02: A02_WALK, A03: A03_WALK, A04: A04_WALK, A05: A05_WALK,
  A06: A06_WALK, A07: A07_WALK, A08: A08_WALK, A09: A09_WALK, A10: A10_WALK,
};
