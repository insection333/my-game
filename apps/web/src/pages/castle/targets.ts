// The War room's targets reckoned for the page (session 38): what is known of a target's defence, the
// chance against it, what a win brings, and how it stands for you today. Shared by its rows and its sheet.
import { fmt, t } from '@idle-clash/content';
import { castleEngine as E } from '@idle-clash/features';

export interface Target {
  id: string;
  name: string;
  rating: number;
  spyChance: number | null;
  struck: number | null;
  shieldedUntil: number | null;
  merc: E.Mercenary | null;
  /** The fortress's tier, for the fortress's sheet (session 167); null for a lord or a stronghold. */
  fortress?: number | null;
}

export const pct = (p: number) => fmt.chance(p);
export const sheetOf = (id: string) => `${location.pathname}?panel=target&target=${encodeURIComponent(id)}`;

/** What the last scouting of a lord saw, if any. */
export function scoutingOf(logs: readonly E.CastleReport[], id: string) {
  const found = logs.find(
    (l) => l.kind === 'spyOut' && l.data.foe === id && l.data.report && typeof l.data.report === 'object',
  );
  return found ? { at: found.at, report: found.data.report as Record<string, unknown> } : null;
}

/** The side a target defends with: a stronghold as it is, a lord as their last scouting saw them. */
export function defenceOf(c: E.Castle, target: Target, logs: readonly E.CastleReport[], now: number): E.Side | null {
  if (target.merc) return E.mercenarySide(target.merc, E.foeOps(c, target.merc.id, now));
  const seen = scoutingOf(logs, target.id);
  if (!seen) return null;
  const r = seen.report;
  return E.estimatedDefence(
    c,
    {
      defense: Array.isArray(r.defense) ? r.defense.map(Number) : [34, 33, 33],
      trap: typeof r.trap === 'string' ? r.trap : null,
      castellan: typeof r.castellan === 'string' ? r.castellan : null,
    },
    target.rating,
    now,
    E.sabotageSent(logs, target.id, now),
  );
}

/** What a win against a target brings, in a line. */
export function paysLine(
  c: E.Castle,
  target: Target,
  chest: number,
  logs: readonly E.CastleReport[],
  now: number,
): string {
  if (target.merc) {
    const pays = E.strongholdSpoils(c, target.merc, chest, now);
    // A bounty is said when it is worth saying (session 308): a new lord's read "a bounty of 15 gold" beside a
    // 6,098-gold siege, a reward that read as a joke; under a tenth of the fee, the war marks are what it pays.
    const fee = E.mercenaryCosts(c, target.merc, now).gold;
    return pays.bounty > 0 && pays.bounty * BOUNTY_WORTH >= fee
      ? t('castle.target.pays', { marks: fmt.int(pays.marks), gold: fmt.short(pays.bounty) })
      : t('castle.target.paysMarks', { marks: fmt.int(pays.marks) });
  }
  const raidable = scoutingOf(logs, target.id)?.report.raidable;
  const pays = E.lordSpoils(c, target.rating, typeof raidable === 'number' ? raidable : null, now);
  const marks = `${fmt.int(pays.marks[0])}–${fmt.int(pays.marks[1])}`;
  return pays.gold === null
    ? t('castle.target.paysLordUnscouted', { marks })
    : t('castle.target.paysLord', { gold: fmt.short(pays.gold), marks });
}

export type Standing = { kind: 'fallen' | 'shielded' | 'twice'; text: string } | { kind: 'once'; text: string };

/** How a target stands for you today: fallen, shielded, sieged once or twice, or free (null). */
export function standingOf(c: E.Castle, target: Target, now: number): Standing | null {
  const pair = E.pairOf(c, target.id, now);
  if (pair.fell) return { kind: 'fallen', text: t('castle.target.fallen') };
  if (target.shieldedUntil !== null && target.shieldedUntil > now)
    return { kind: 'shielded', text: t('castle.target.shielded', { time: fmt.duration(target.shieldedUntil - now) }) };
  if (pair.sieges.length >= 2) return { kind: 'twice', text: t('castle.target.twice') };
  if (pair.sieges.length === 1) return { kind: 'once', text: t('castle.target.once') };
  return null;
}

/** A stronghold no roll can take (session 75): its chance is exact, and at nought a siege only pays and
 *  wounds, so its button is closed. A lord's chance is an estimate, and stays open. */
export const outOfReach = (target: Target, chance: number | null) => target.merc !== null && chance === 0;

/** A bounty is said when it is worth a tenth of the siege's fee or more (session 308). */
export const BOUNTY_WORTH = 10;

/** The heal that brings a foe held back by the wounds into reach (session 308): all of them, at once, for its
 *  AP and gold; a new lord's first lost siege held every stronghold back with only "heal them on the Army". */
export const healAll = (castle: E.Castle, now: number) => E.instantCost(castle, castle.infirmaryPct, now);

/** A foe held beyond reach by the lord's own wounded alone (session 145): no roll takes it now, yet some
 *  would with the troops healed, so the row names the wounds rather than the foe. */
export function heldByWounds(castle: E.Castle, def: E.Side, now: number): boolean {
  if (castle.infirmaryPct <= 0 || E.winChance(E.bestOffense(castle, def, now).r) > 0) return false;
  return E.winChance(E.bestOffense({ ...castle, infirmaryPct: 0 }, def, now).r) > 0;
}

/** A scouted lord under even odds (session 142): their walls hold an even siege, and the spies can tip it
 *  (two poisonings take an even siege near certain), so the row says so until they have. */
export const spiesWouldTip = (target: Target, chance: number | null) =>
  target.merc === null && chance !== null && chance < 0.5;
