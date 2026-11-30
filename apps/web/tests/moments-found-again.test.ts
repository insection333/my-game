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

// Session 311: a Rare find found again still ranked above an elite deed and a mastery step, so moments raised
// together led with "Rare find: Torn banner" and folded the deed or step under it as "Also".
describe('a Rare find found again among other moments', () => {
  it('leads neither a deed nor a mastery step', () => {
    const deed: GameEvent = {
      type: 'deedDone',
      at: T,
      deed: 'woodcutting-50',
      name: 'Woodcutting 50',
      icon: null,
      tier: 'elite',
      points: 25,
      mark: '50',
    };
    const step: GameEvent = {
      type: 'masteryStep',
      at: T,
      action: { feature: 'woodcutting', id: 'pine-tree' },
      step: 4,
    };
    expect(momentsFrom([find('rare', false), deed], T - 1, FEATURES)[0].title).not.toMatch(/Rare find/);
    expect(momentsFrom([find('rare', false), step], T - 1, FEATURES)[0].title).not.toMatch(/Rare find/);
  });
});
