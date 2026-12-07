// Session 327: the page's notices keep what the tray draws, so a night's finds never push a siege out.
import type { GameEvent } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { keptNotices, rereadNotices } from '../src/game/notices-kept.ts';

const T = Date.UTC(2026, 10, 20, 9);

describe("the page's notices", () => {
  it('keep a siege behind a night of finds and levels', () => {
    const siege: GameEvent = { type: 'castleBesieged', at: T, foe: 'Alder', outcome: 'graze', lost: 5_000, marks: 3 };
    const night: GameEvent[] = Array.from({ length: 150 }, (_, i) => ({
      type: 'find',
      at: T + i + 1,
      skill: 'woodcutting',
      item: 'birds-nest',
      rarity: 'uncommon',
      first: false,
    }));
    const level: GameEvent = { type: 'levelUp', at: T + 200, skill: 'woodcutting', level: 40 };
    expect(keptNotices([...night, level], [siege])).toEqual([level, siege]);
  });

  // Session 330: read again as the channel reopens, with what the channel told after that read was made.
  it('are read again, keeping what the channel told since', () => {
    const at = (n: number): GameEvent => ({ type: 'levelUp', at: T + n, skill: 'woodcutting', level: 10 + n });
    expect(rereadNotices([at(2), at(1)], [at(3), at(1)])).toEqual([at(3), at(2), at(1)]);
    expect(rereadNotices([], [at(1)])).toEqual([at(1)]);
  });
});
