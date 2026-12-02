// The realm's boss of the week (session 174): one of the three bosses is the realm's each week, and every
// player fights it once a day from the Combat lane, at their own measure: the realm's version of it is the
// strongest foe they fare well against, with a boss's health. A win is a strike; the server counts the
// realm's strikes (the save holds only its own) and, when the week's are enough, the boss falls and everyone
// who struck takes a share. The server tells the save how the realm's week stands (`features.realm`,
// written before each request, as the castle is), so the page and the rules read it.
import type { State } from '@idle-clash/kernel';
import { z } from 'zod';
import { FOES, type Foe } from './combat/data.ts';
import { oddsFor } from './combat/odds.ts';
import type { Trait } from './combat/foes.ts';
import { BOSSES, type Boss } from './expeditions/data.ts';
import { seasonAt } from './season.ts';
import { skillLevel } from './skill.ts';
import { weekEnds, weekOf } from './week-time.ts';

const DAY = 86_400_000;
/** The realm's boss has a boss's health: this many times the foe it is measured from. */
export const REALM_HP = 4;
/** A strike pays this many times the foe's gold, and marks. */
export const REALM_GOLD = 4;
export const REALM_MARKS = 2;
/** A share of a fallen boss: marks, and gold as so many strikes'. */
export const REALM_SHARE_MARKS = 10;
export const REALM_SHARE_STRIKES = 10;
/** Strikes the week asks for each player who struck the realm's boss last week (most of them striking on
 *  three days of seven fell it, so friends who drift off leave it within the rest's reach), and the least it
 *  asks, which one player alone gives in four days (session 198). */
export const REALM_PER_PLAYER = 3;
export const REALM_LEAST = 4;

export { weekEnds, weekOf };

/** The boss that is the realm's in a week: the six in turn (three before session 210). */
export function realmBossIn(week: string): Boss {
  const n = Math.round(Date.parse(`${week}T00:00:00Z`) / (7 * DAY));
  return BOSSES[((n % BOSSES.length) + BOSSES.length) % BOSSES.length];
}

/** How the realm's week stands, as the server tells the save. */
export const RealmMirror = z
  .object({
    week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    needed: z.number().int().nonnegative(),
    strikes: z.number().int().nonnegative(),
    mine: z.number().int().nonnegative(),
    fell: z.boolean(),
    /** A fallen boss this player struck, this week or last, whose share they may take. */
    owed: z
      .object({ week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), boss: z.string().max(64) })
      .strict()
      .nullable(),
  })
  .strict();
export type RealmMirror = z.infer<typeof RealmMirror>;

/** The realm's week as the server last told it; null where it has not (a test's save, the simulation). */
export function realmOf(state: State): RealmMirror | null {
  const r = RealmMirror.safeParse(state.features.realm);
  return r.success ? r.data : null;
}

/** The season's mark on the realm's boss (session 221): each season it fights one of the bosses' ways, in
 *  turn (all but the Ember Wyrm's turn of style, which a foe of the same style would not show), whatever
 *  boss is the realm's that week. None before the first season. */
export function realmMarkAt(at: number): Trait | null {
  const season = seasonAt(at);
  if (!season) return null;
  const ways = BOSSES.map((b) => b.trait).filter((tr): tr is Trait => !!tr && tr.kind !== 'shift');
  return ways[(season.number - 1) % ways.length];
}

/** A foe as the realm's boss: a boss's health, in the realm boss's name, with the season's mark. */
function asRealm(base: Foe, at: number): Foe {
  const boss = realmBossIn(weekOf(at));
  const mark = realmMarkAt(at);
  return {
    ...base,
    id: `realm:${boss.id}:${base.id}`,
    hp: base.hp * REALM_HP,
    gold: base.gold * REALM_GOLD,
    ...(mark ? { trait: mark } : {}),
  };
}

/** The realm's boss at this player's measure: made from the strongest foe open to them whose realm's version
 *  (four times the health) they still fare well against (Easy or Fair), so the boss is one they can beat
 *  (session 181: measured from the foe itself, a player three weeks in met it "Too strong"); else from the
 *  weakest. Null for a player who cannot fight. */
export function realmFoe(state: State, at: number): Foe | null {
  const hp = skillLevel(state, 'hitpoints');
  const open = FOES.filter((f) => f.hitpoints <= hp);
  if (!open.length) return null;
  let base: Foe | null = null;
  for (const f of open) {
    const o = oddsFor(state, asRealm(f, at));
    if (!o) return null;
    if (o.verdict === 'easy' || o.verdict === 'fair') base = f;
  }
  return asRealm(base ?? open[0], at);
}

/** The realm's boss a share is paid by: at the player's measure, or, with no weapon worn to measure them by
 *  (taken off since their strike), the weakest open to them (session 326: the share paid no gold). */
export function realmShareFoe(state: State, at: number): Foe {
  const hp = skillLevel(state, 'hitpoints');
  return realmFoe(state, at) ?? asRealm(FOES.filter((f) => f.hitpoints <= hp)[0] ?? FOES[0], at);
}
