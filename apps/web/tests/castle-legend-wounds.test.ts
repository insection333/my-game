// Session 312: a chamber of the legendary siege held beyond reach by the lord's own wounded alone (a chamber lost
// wounds the troops, as a siege does) read "your troops need more levels to take it" with its Assault closed,
// where the fortress and the strongholds have named the wounds since session 145 and offered Heal since 308.
import { castleEngine as E } from '@idle-clash/features';
import { describe, expect, it } from 'vitest';
import { legendNow, legendOdds } from '../src/pages/castle/Legend.tsx';
import { woundedWords } from '../src/pages/castle/Fortress.tsx';
import { heldByWounds } from '../src/pages/castle/targets.ts';

/** Late in the first season, its eight chambers open. */
const AT = Date.UTC(2026, 11, 26, 9);
const castleAt = (wounded: number): E.Castle => {
  const c = E.syncCastle(E.newCastle('a', AT - 86_400_000), AT).castle;
  const levels = Object.fromEntries(Object.keys(c.levels).map((k) => [k, 20])) as E.Castle['levels'];
  const grown = { ...c, levels, incursionTier: 12 };
  // Its might fixed at the season's first assault, the last chamber next.
  return {
    ...grown,
    legendSeason: 1,
    legendTaken: 7,
    legendBase: Math.round(E.mightOf(grown, AT)),
    infirmaryPct: wounded,
  };
};

describe("a legend's chamber held back by wounds", () => {
  it('names the wounds where healing would bring it within reach', () => {
    const wounds = [10, 20, 30, 40, 50, 60].find((w) => legendNow(castleAt(w), AT)?.chance === 0)!;
    expect(wounds).toBeDefined();
    expect(legendNow(castleAt(0), AT)!.chance).toBeGreaterThan(0);
    const wounded = castleAt(wounds);
    const l = legendNow(wounded, AT)!;
    expect(heldByWounds(wounded, l.side, AT)).toBe(true);
    expect(legendOdds(wounded, l, AT)).toBe(woundedWords(wounded));
  });
});
