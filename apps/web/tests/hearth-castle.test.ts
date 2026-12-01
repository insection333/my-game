// Castle Clash on the Hearth's Next up (session 167): before it opens, how far off it is, closing the list;
// once it can be raised, that it is ready, leading it.
import { XP_TABLE } from '@idle-clash/content';
import { allSkills, castleEngine as E } from '@idle-clash/features';
import { newState, type State } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { castleNote } from '../src/pages/HearthCastle.tsx';

const T0 = Date.UTC(2026, 10, 22, 9);
/** A save at a total level: every skill at 1, the first `extra` levels on woodcutting. */
const at = (total: number): State => {
  const s = newState(1, T0);
  const ones = allSkills().length;
  return { ...s, skills: { ...s.skills, woodcutting: { xp: XP_TABLE[1 + total - ones] } } };
};

describe('Castle Clash on the Hearth', () => {
  it('says how far off it opens, then that the castle is ready to raise', () => {
    expect(castleNote(at(11), T0)).toEqual({ text: 'Opens at total level 30: 19 levels away', first: false });
    expect(castleNote(at(29), T0)).toEqual({ text: 'Opens at total level 30: 1 level away', first: false });
    expect(castleNote(at(30), T0)).toEqual({ text: 'Your castle is ready to raise', first: true });
  });
});

// Session 313: the fun plan (session 308) promised that the Hearth names a level-up the lord can pay now, as a
// hands-off lord's castle stood at the same rating all week (541 on day 1 and day 7), its growth behind menus
// the Hearth never pointed to; it was never built.
describe("a castle's level-up on the Hearth", () => {
  const lord = (gold: number): State => {
    const c = E.syncCastle(E.newCastle('a', T0 - 86_400_000), T0).castle;
    const mirror = E.mirrorFor({ ...c, lastCtaDateUtc: new Date(T0).toISOString().slice(0, 10) }, 40, T0);
    const s = at(40);
    return { ...s, items: { ...s.items, gold }, features: { ...s.features, castle: mirror } };
  };

  it('names the cheapest level-up while the purse pays for it, and nothing while it does not', () => {
    const note = castleNote(lord(10_000_000), T0);
    expect(note?.first).toBe(false);
    expect(note?.text).toMatch(/^Level up .+ for \d/);
    expect(castleNote(lord(10), T0)).toBeNull();
  });

  it('says nothing once the castle is past its young days, its purse full or not', () => {
    const c = E.syncCastle(E.newCastle('a', T0 - 86_400_000), T0).castle;
    const levels = Object.fromEntries(Object.keys(c.levels).map((k) => [k, 8])) as E.Castle['levels'];
    const grown = { ...c, levels, lastCtaDateUtc: new Date(T0).toISOString().slice(0, 10) };
    const s = at(40);
    const rich = {
      ...s,
      items: { ...s.items, gold: 1e12 },
      features: { ...s.features, castle: E.mirrorFor(grown, 40, T0) },
    };
    expect(castleNote(rich, T0)).toBeNull();
  });

  // Session 317: a castle paying from its treasury was offered a level-up the treasury held, edict's need and
  // all, so following the Hearth darkened the edict its lord chose; it counts what lies above the need alone.
  it("offers from the treasury only what lies above the edict's need", () => {
    const c = E.syncCastle(E.newCastle('a', T0 - 86_400_000), T0).castle;
    const call = new Date(T0).toISOString().slice(0, 10);
    const need = E.requiredTreasury(c, 40);
    const price = E.cheapestLevelUp(c, T0)!.gold;
    const save = (treasury: number) => {
      const castle = { ...c, edict: 'harvest' as const, payFromTreasury: true, treasury, lastCtaDateUtc: call };
      const s = at(40);
      return { ...s, items: { ...s.items, gold: 0 }, features: { ...s.features, castle: E.mirrorFor(castle, 40, T0) } };
    };
    expect(castleNote(save(need + price - 1), T0)).toBeNull();
    expect(castleNote(save(need + price + 1), T0)?.text).toMatch(/^Level up .+ for \d/);
  });
});
