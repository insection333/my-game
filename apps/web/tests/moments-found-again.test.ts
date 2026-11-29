// A Rare find the log already holds is a small toast while playing (session 304): at 1 in 500 an action,
// four lanes bring one every few minutes, and a banner each time for "Torn banner" again made a find read as
// noise. A first find and a Legendary keep their banner and the centre.
import '../src/late-icons.ts';
import { FEATURES } from '@idle-clash/features';
import type { GameEvent } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { momentsFrom } from '../src/shell/moments.ts';

const T = Date.UTC(2026, 10, 30, 9);
const find = (rarity: 'rare' | 'legendary', first: boolean): GameEvent => ({
  type: 'find',
  at: T,
  skill: 'woodcutting',
  item: rarity === 'rare' ? 'carved-acorn' : 'silverbark-seed',
  rarity,
  first,
});

describe('a find while playing', () => {
  it('is a toast when the log already holds it', () => {
    expect(momentsFrom([find('rare', false)], T - 1, FEATURES)[0].size).toBe('toast');
  });
  it('keeps its banner when it is new, and the centre when it is Legendary', () => {
    expect(momentsFrom([find('rare', true)], T - 1, FEATURES)[0].size).toBe('banner');
    expect(momentsFrom([find('legendary', false)], T - 1, FEATURES)[0].size).toBe('centre');
  });
});
