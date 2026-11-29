// Systems opened over the first days (session 305, the fun plan of 30 November). Nine minutes into the game a
// newcomer's Hearth held the realm's boss, bounties, the pedlar and the week's contract beside Castle Clash, so
// none of them was a story and the first week had nothing new to bring. Each now opens at a total level and is
// said once as it opens; a save already playing hears of nothing it already has.
import { newState, type State } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import '../src/index.ts';
import { REALM_RULES } from '../src/expeditions/realm.ts';
import { lotsOf } from '../src/shared/pedlar-lots.ts';
import { offersFor } from '../src/shared/bounty.ts';
import { isOpen, OPENINGS, sayOpenings } from '../src/shared/openings.ts';
import { totalLevel } from '../src/shared/standing.ts';
import { XP_TABLE } from '@idle-clash/content';

const xpForLevel = (level: number) => XP_TABLE[level];

const T = Date.UTC(2026, 10, 30, 9);
/** A player whose total level is about `total`: Woodcutting and Melee raised, the rest at their start. */
function at(total: number): State {
  const s = newState(7, T);
  const base = totalLevel(s);
  const wc = Math.min(99, 1 + Math.ceil((total - base) / 2));
  const melee = Math.max(1, 1 + (total - base) - (wc - 1));
  s.skills.woodcutting = { xp: xpForLevel(wc) };
  s.skills.melee = { xp: xpForLevel(melee) };
  s.found = { 'birds-nest': T };
  return s;
}

describe('a system opened by the total level', () => {
  it('stays closed below its level, and opens at it', () => {
    for (const o of OPENINGS) {
      expect(isOpen(at(o.level - 2), o.id)).toBe(false);
      expect(isOpen(at(o.level + 1), o.id)).toBe(true);
    }
  });

  it('keeps the pedlar and bounties away until they open', () => {
    expect(lotsOf(at(40), '2026-11-30')).toEqual([]);
    expect(lotsOf(at(70), '2026-11-30').length).toBeGreaterThan(0);
    expect(offersFor(at(60), T, () => ({ secondsPerFight: 6 }))).toEqual([]);
    expect(offersFor(at(90), T, () => ({ secondsPerFight: 6 })).length).toBeGreaterThan(0);
  });

  it('refuses the realm’s boss until it opens, saying the level', () => {
    const ctx = { state: at(60), at: T, startedAt: T } as never;
    expect(REALM_RULES.check(ctx, { feature: 'expeditions', id: 'realm' })).toEqual({
      code: 'needsTotal',
      detail: { level: 100 },
    });
  });

  it('is said once as it opens, and not at all to a save already past it', () => {
    const playing = at(120);
    expect(sayOpenings(playing, T)).toEqual([]);
    expect(sayOpenings(playing, T)).toEqual([]);
    const newcomer = at(30);
    expect(sayOpenings(newcomer, T)).toEqual([]);
    newcomer.skills.woodcutting = { xp: xpForLevel(70) };
    expect(sayOpenings(newcomer, T).map((e) => (e.type === 'opened' ? e.what : ''))).toEqual([
      'contract',
      'pedlar',
      'bounties',
    ]);
    expect(sayOpenings(newcomer, T)).toEqual([]);
  });
});
