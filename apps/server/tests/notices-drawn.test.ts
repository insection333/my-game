// Session 327: the newest hundred notices kept for a player were taken by events the tray never draws (a Rare
// find the log already holds, which comes by the dozen; a piece tempered, a lot handed to the pedlar, a gift to
// the realm's work, an heirloom forged, each a press its moment answers), so a siege fell out of the tray, and out
// of the cheers' occasions, behind them. Only what the tray draws is kept.
import type { GameEvent } from '@idle-clash/kernel';
import { afterEach, describe, expect, it } from 'vitest';
import { isNotice } from '../src/game/notices.ts';
import { server, type TestServer } from './helpers.ts';

let s: TestServer;
afterEach(() => s?.close());

const T = Date.UTC(2026, 10, 20, 9);
const undrawn: GameEvent[] = [
  { type: 'find', at: T, skill: 'woodcutting', item: 'carved-acorn', rarity: 'rare', first: false },
  { type: 'gearTempered', at: T, item: 'bronze-sword', step: 1 },
  { type: 'pedlarPaid', at: T, item: 'birds-nest', count: 3, gold: 900, favour: 4 },
  { type: 'realmGiven', at: T, season: 1, work: 'beacon', worth: 1_000 },
  { type: 'heirloomForged', at: T, item: 'troll-blade' },
];

describe('the notices kept', () => {
  it('are only what the tray draws', () => {
    for (const e of undrawn) expect(isNotice(e), e.type).toBe(false);
    expect(
      isNotice({
        type: 'castleLegend',
        at: T,
        legend: 'the-ember-crown',
        chamber: 7,
        won: true,
        marks: 80,
        taken: true,
      }),
    ).toBe(true);
  });

  it('keep a siege behind a day of Rare finds found again', async () => {
    s = await server();
    const siege: GameEvent = { type: 'castleBesieged', at: T, foe: 'Alder', outcome: 'graze', lost: 5_000, marks: 3 };
    s.ctx.notices.add('p', [siege]);
    s.ctx.notices.add(
      'p',
      Array.from({ length: 150 }, (_, i) => ({ ...undrawn[0], at: T + i + 1 })),
    );
    expect(s.ctx.notices.list('p')).toContainEqual(siege);
  });
});
