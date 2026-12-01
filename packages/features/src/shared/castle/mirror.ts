// Castle Clash in the rest of the game (DESIGN.md section 7): the Sovereign Edict's bonus, mirrored into
// the save as `features.castle` so the pure engine can play time away from the save alone. The server
// writes it from the castle's row in every request of the owner's; each skill and every fight reads it
// here. `until` is when upkeep would take the treasury under its requirement (at the fullest rate), so an
// edict never outlives its gold while its lord is away.
import type { State } from '@idle-clash/kernel';
import { BUILDINGS, CHARTER_PCT, ECONOMY, EDICTS, EVOLUTION_LEVELS, UNITS } from '@idle-clash/content';
import { z } from 'zod';
import type { Castle } from './castle.ts';
import { avgLevel, edictBonusPct, levelCost, requiredTreasury } from './economy.ts';
import { partReader } from '../part.ts';
import { seasonAt } from '../season.ts';
import { chamberOpens, LEGEND } from './legend.ts';

const Count = z.number().int().min(0).max(1e9);
/** Gold, which a castle's later levels take by the billion. */
const Gold = z.number().int().min(0).max(1e15);
/** The castle's standing, for the deeds that read it (session 33): its average level (whole), fortresses
 *  taken, war marks earned, relic levels forged and War College ranks studied. */
export const CastleStanding = z
  .object({
    level: Count,
    taken: Count,
    marks: Count,
    relics: Count,
    studies: Count,
    /** The most tempers on any one relic. */
    tempered: Count.optional(),
    /** Days all five strongholds fell (session 38). */
    routs: Count.optional(),
    /** Seasons the legendary siege was taken in (session 220). */
    legends: Count.optional(),
    /** The season's legend as far as it went, once the castle faces it (session 223), for the Hearth. */
    legend: z.object({ season: Count, taken: Count }).strict().optional(),
    /** The cheapest level a troop or building takes next (session 313), for the Hearth to name while the lord
     *  can pay it: its gold, and the treasury's gold when the castle pays from it (else the purse pays). */
    levelUp: z
      .object({ id: z.string().max(32), gold: Gold, funds: Gold.nullable() })
      .strict()
      .optional(),
    /** The day of the last Call to arms answered, for the Hearth's reminder. */
    called: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
  })
  .strict();
export type CastleStanding = z.infer<typeof CastleStanding>;

export const CastleMirror = z
  .object({
    edict: z.enum(['harvest', 'vigor', 'fortune']).nullable(),
    /** The edict's bonus in percent (5 to 10, more with excavation). */
    pct: z.number().min(0).max(50),
    until: z.number(),
    standing: CastleStanding.optional(),
    /** The charters' ranks (session 249), read by the skills and fights; absent before the first. */
    charters: z
      .object({
        land: z.number().int().min(0).max(5),
        craft: z.number().int().min(0).max(5),
        arms: z.number().int().min(0).max(5),
      })
      .strict()
      .optional(),
  })
  .strict();
export type CastleMirror = z.infer<typeof CastleMirror>;

export const NO_EDICT: CastleMirror = { edict: null, pct: 0, until: 0 };

/** The mirror in a save; a part that does not read is no edict. */
export const mirrorOf: (state: State) => CastleMirror = partReader('castle', CastleMirror, NO_EDICT);

/** Whether a lord with a castle has yet to answer today's Call to arms, as their save last heard. */
export const callAwaits = (state: State, now: number): boolean => {
  const standing = mirrorOf(state).standing;
  return !!standing && standing.called !== new Date(now).toISOString().slice(0, 10);
};

/** The season's legend chamber that stands open and untaken (session 223), as the save last heard: a week's
 *  chamber waiting for the lord, for the Hearth's Next up; null when none waits. */
export function legendAwaits(state: State, now: number): { season: number; n: number } | null {
  const legend = mirrorOf(state).standing?.legend;
  const season = seasonAt(now)?.number;
  if (!legend || !season) return null;
  const n = legend.season === season ? legend.taken : 0;
  return n < LEGEND.CHAMBERS && chamberOpens(season, n) <= now ? { season, n } : null;
}

/** The cheapest single level a troop or building takes next, in gold (materials aside: they only lessen it). A
 *  castle paying from its treasury offers only what lies above its edict's need (session 317: the Hearth offered a
 *  level-up that took the treasury under it, and following it darkened the edict the lord chose). */
export function cheapestLevelUp(c: Castle, now: number, totalLevel = 0): NonNullable<CastleStanding['levelUp']> | null {
  const best = [...BUILDINGS, ...UNITS]
    .filter((x) => c.levels[x.id] < ECONOMY.MAX_LEVEL)
    .map((x) => ({ id: x.id, gold: Math.ceil(levelCost(c, x.cost, c.levels[x.id], now)) }))
    .sort((a, b) => a.gold - b.gold)[0];
  const need = c.edict ? requiredTreasury(c, totalLevel) : 0;
  return best ? { ...best, funds: c.payFromTreasury ? Math.max(0, Math.floor(c.treasury - need)) : null } : null;
}

/** A level-up the lord can pay now, as their save last heard (session 313: the fun plan's promise that the Hearth
 *  names one, as a hands-off lord's castle stood still all week behind menus nothing pointed to). */
export function levelUpAwaits(state: State): { id: string; gold: number; treasury: boolean } | null {
  const up = mirrorOf(state).standing?.levelUp;
  if (!up) return null;
  const funds = up.funds ?? state.items.gold ?? 0;
  return funds >= up.gold ? { id: up.id, gold: up.gold, treasury: up.funds !== null } : null;
}

/** A lord's castle standing as their save holds it, or null before their castle is raised. */
export const castleStanding = (state: State): CastleStanding | null => mirrorOf(state).standing ?? null;

/** What the deeds read of a castle. */
export function standingOf(c: Castle): CastleStanding {
  const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
  return {
    level: Math.floor(avgLevel(c)),
    taken: Math.max(0, c.incursionTier - 1),
    marks: Math.floor(c.warMarksEarned),
    relics: sum(c.relics),
    studies: sum(c.techs),
    tempered: Math.max(0, ...Object.values(c.tempers)),
    routs: c.routs,
    legends: c.legends,
    ...(c.incursionTier >= LEGEND.OPENS_AT_TIER ? { legend: { season: c.legendSeason, taken: c.legendTaken } } : {}),
    called: c.lastCtaDateUtc,
  };
}

/** The bonus an edict gives at a moment to what it lifts: XP, finds or fight gold. */
export function edictPct(state: State, at: number, lifts: 'xp' | 'finds' | 'fightGold'): number {
  const m = mirrorOf(state);
  if (!m.edict || at >= m.until) return 0;
  return EDICTS.find((e) => e.id === m.edict)?.lifts === lifts ? m.pct : 0;
}

/** The mirror a castle gives its lord now: no edict when none is chosen or the treasury is short; else its
 *  bonus, until the moment upkeep (2% a day, compounding, while not paused) takes the treasury under the
 *  requirement. Paused upkeep keeps the edict until the lord's next Call to arms rewrites the mirror. */
export function mirrorFor(c: Castle, totalLevel: number, now: number): CastleMirror {
  // Held to the mirror's own bound (session 259: the castle's growth lifts it, and a mirror past 50 would not read).
  const pct = Math.min(50, edictBonusPct(c, totalLevel));
  // While the castle is young (below its troops' second evolution, about the first two months): a hands-off lord
  // learns that gold grows it; a lord past it has learnt, and the row would stand in Next up for good beside a
  // purse of millions (session 315).
  const up = avgLevel(c) < EVOLUTION_LEVELS[1] ? cheapestLevelUp(c, now, totalLevel) : null;
  const standing = { ...standingOf(c), ...(up ? { levelUp: up } : {}) };
  // The charters cross over whether an edict is paid or not (session 249).
  const charters = Object.values(c.charters).some((n) => n > 0) ? { ...c.charters } : undefined;
  if (!c.edict || pct <= 0) return { ...NO_EDICT, standing, ...(charters ? { charters } : {}) };
  const req = requiredTreasury(c, totalLevel);
  const days = Math.log(req / c.treasury) / Math.log(1 - ECONOMY.UPKEEP_PER_DAY);
  const crossing = now + Math.max(0, days) * 86_400_000;
  const pauseAt = c.lastCtaDateUtc
    ? Date.parse(`${c.lastCtaDateUtc}T00:00:00Z`) + ECONOMY.UPKEEP_PAUSE_MS
    : Number.NEGATIVE_INFINITY;
  const until = crossing <= pauseAt ? crossing : Number.MAX_SAFE_INTEGER;
  return {
    edict: c.edict as CastleMirror['edict'],
    pct,
    until: Math.floor(until),
    standing,
    ...(charters ? { charters } : {}),
  };
}

/** What a charter gives now, in percent (session 249): 1% a rank. */
export function charterPct(state: State, id: 'land' | 'craft' | 'arms'): number {
  return (mirrorOf(state).charters?.[id] ?? 0) * CHARTER_PCT;
}
