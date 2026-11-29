// Finds told by their worth (session 304, the fun plan of 30 November). The Rare and Legendary rates stay as
// they are, but a newcomer's week brought some two hundred Rare finds already in the log, each a line of the
// recap ("Rare find: Torn banner ×9", "Rare find: Heartwood knot ×3", ...), each a banner while playing and a
// line of Today, so a find stopped feeling like a find. A find new to the log and a Legendary keep their moment
// and lead; a Rare find seen before folds into one line of the recap, and is left to the recap and the log.
import { newState, summarizeAway, type GameEvent } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { recap } from '../src/index.ts';

const find = (at: number, item: string, rarity: 'rare' | 'legendary', first = false): GameEvent => ({
  type: 'find',
  at,
  skill: 'woodcutting',
  item,
  rarity,
  first,
});

describe('Rare finds the log already holds', () => {
  const before = newState(1, 0);
  const events = [
    ...Array.from({ length: 9 }, (_, i) => find(1 + i, 'torn-banner', 'rare')),
    ...Array.from({ length: 4 }, (_, i) => find(20 + i, 'heartwood-knot', 'rare')),
    find(30, 'carved-acorn', 'rare'),
    find(31, 'ancient-coin', 'rare'),
  ];
  const lines = recap.recapLines(summarizeAway(before, before, events, 8 * 3600_000));

  it('fold into one line of the recap, named by the most found', () => {
    const rare = lines.filter((l) => l.kind === 'rare');
    expect(rare.map((l) => l.text)).toEqual(['15 Rare finds: Torn banner ×9, Heartwood knot ×4, Carved acorn']);
    expect(rare[0].icon).toBe('torn-banner');
  });

  it('stay one line of their own when only one kind came', () => {
    const one = recap.recapLines(summarizeAway(before, before, events.slice(0, 3), 3600_000));
    expect(one.filter((l) => l.kind === 'rare').map((l) => l.text)).toEqual(['Rare find: Torn banner ×3']);
  });

  it('are left out of the tray, where a first find and a Legendary stay', () => {
    expect(recap.noticeLine(find(1, 'torn-banner', 'rare'))).toBeNull();
    expect(recap.noticeLine(find(1, 'torn-banner', 'rare', true))?.kind).toBe('newFind');
    expect(recap.noticeLine(find(1, 'silverbark-seed', 'legendary'))?.kind).toBe('legendary');
  });
});
