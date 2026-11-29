// Castle Clash's first day (session 308, the fun plan of 30 November). The review's new lord took the fortress,
// lost one siege, and every stronghold then read "Beyond you while 14% of your troops are wounded: heal them on
// the Army", their day over after two battles; and a stronghold "paid 10 war marks and a bounty of 15 gold"
// beside a 6,098-gold siege. Where the wounds alone hold a foe back, Heal stands in its row at the price that
// heals them all; a bounty is said only when it is worth a tenth of the fee.
import { castleEngine as E } from '@idle-clash/features';
import { describe, expect, it } from 'vitest';
import { BOUNTY_WORTH, healAll, paysLine, type Target } from '../src/pages/castle/targets.ts';

const T0 = Date.UTC(2026, 10, 30, 2);
const raised = E.newCastle('a', T0 - 3_600_000);
const lord = { ...raised, rating: E.bastionRating(raised) };
const strongholds = (c: E.Castle): Target[] =>
  E.mercenaries(c, T0, 5).map((m) => ({
    id: m.id,
    name: m.id,
    rating: m.rating,
    spyChance: null,
    struck: null,
    shieldedUntil: null,
    merc: m,
  }));

describe("a new lord's first day", () => {
  it('heals every wounded troop at one price, the AP whole and the gold by the points healed', () => {
    const wounded = { ...lord, infirmaryPct: 14 };
    const heal = healAll(wounded, T0);
    expect(heal).toEqual(E.instantCost(wounded, 14, T0));
    const healed = E.mendNow({ castle: wounded, purse: 1_000_000 }, 'wounds', T0);
    expect(healed.ok && healed.castle.infirmaryPct).toBe(0);
    expect(healed.ok && 1_000_000 - healed.purse).toBe(heal.gold);
  });

  // Session 310: the replayed week found the heal for a new lord's first lost siege at 27,983 gold against a
  // purse of 11,500, so Heal stood closed; a young castle's heal is priced for a young purse, as its war is.
  it('prices a young castle\u2019s heal for a young purse, about as a siege', () => {
    const heal = healAll({ ...lord, infirmaryPct: 14 }, T0);
    const siege = E.mercenaryCosts(lord, E.mercenaries(lord, T0, 5)[0], T0).gold;
    expect(heal.gold).toBeLessThan(siege * 1.25);
  });

  it('says a bounty only when it is worth a tenth of the siege', () => {
    for (const target of strongholds(lord)) {
      const fee = E.mercenaryCosts(lord, target.merc!, T0).gold;
      const bounty = E.strongholdSpoils(lord, target.merc!, 2_000_000, T0).bounty;
      const line = paysLine(lord, target, 2_000_000, [], T0);
      if (bounty * BOUNTY_WORTH < fee) expect(line).toMatch(/^Pays [0-9,]+ war marks$/);
      else expect(line).toContain('bounty');
    }
    // A realm's war chest low, as a new server's is: a few gold against a siege of thousands.
    const first = strongholds(lord)[0];
    const bounty = E.strongholdSpoils(lord, first.merc!, 10_000, T0).bounty;
    expect(bounty).toBeGreaterThan(0);
    expect(bounty * BOUNTY_WORTH).toBeLessThan(E.mercenaryCosts(lord, first.merc!, T0).gold);
    expect(paysLine(lord, first, 10_000, [], T0)).toMatch(/^Pays [0-9,]+ war marks$/);
  });
});
