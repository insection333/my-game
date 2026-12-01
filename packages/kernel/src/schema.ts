// The save document, version 1. Strict: a document that fails this schema is mended (mend.ts)
// before the engine ever sees it.
import { z } from 'zod';

export const SAVE_VERSION = 2;

export const LANE_IDS = ['gathering', 'gathering2', 'artisan', 'combat'] as const;
export type LaneId = (typeof LANE_IDS)[number];
/** The kind of work an action does; gathering2 (opened by the fire) takes gathering actions. */
export type LaneKind = 'gathering' | 'artisan' | 'combat';
export const laneKind = (lane: LaneId): LaneKind => (lane === 'gathering2' ? 'gathering' : lane);

const time = z.number().int().nonnegative();
const count = z.number().int().nonnegative();
const name = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9-]*$/);

export const ActionRef = z.object({ feature: name, id: name }).strict();
export type ActionRef = z.infer<typeof ActionRef>;
export const actionKey = (a: ActionRef) => `${a.feature}:${a.id}`;

/** Codes and event names are camelCase identifiers, like `outOfInputs`. */
const code = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-zA-Z0-9]*$/);

export const StopReason = z
  .object({
    code,
    detail: z.record(z.string(), z.union([z.string().max(200), z.number()])).optional(),
  })
  .strict();
export type StopReason = z.infer<typeof StopReason>;

export const Running = z
  .object({
    action: ActionRef,
    startedAt: time,
    endsAt: time,
    /** A number fixed for this repetition, for rules that decide its course at the start (a fight). */
    seed: z.number().int().min(0).max(0xffffffff).optional(),
    /** Started again by itself when what it ran out of came in from another lane (session 149), so running
     *  dry again is a quiet wait, not a second stop said. */
    waited: z.literal(true).optional(),
  })
  .strict()
  .refine((r) => r.endsAt > r.startedAt, 'an action must end after it starts');
export type Running = z.infer<typeof Running>;

/** How many actions a lane holds to come: Next and two more (session 240). */
export const QUEUE = 3;

export const Lane = z
  .object({
    current: Running.nullable(),
    next: ActionRef.nullable(),
    /** What follows Next, in order (session 240: a lane holds three to come, Next and two more). Only beside a
     *  Next; older saves have none. */
    then: z
      .array(ActionRef)
      .min(1)
      .max(QUEUE - 1)
      .optional(),
    /** Why the lane stopped and when, with the action that stopped (session 89; older saves have none), so
     *  the lane can offer to start it again once put right. */
    stopped: z.object({ reason: StopReason, at: time, action: ActionRef.optional() }).strict().nullable(),
    /** What the lane ran when it went dry and its Next took over (session 316: "smelt, then forge"), so once the
     *  Next runs dry in turn the lane goes back to it as its ingredients come in, the Next queued again behind it.
     *  Forgotten when the player sets the lane's work. Older saves have none. */
    feeder: ActionRef.optional(),
    /** How many random numbers this lane has drawn: its counter in the rng. */
    rolls: count,
  })
  .strict();
export type Lane = z.infer<typeof Lane>;

/**
 * Luck for Uncommon finds, shared by every lane: misses since the last find raise the next chance,
 * and a long stretch of active play with no notable moment makes the next find certain.
 */
export const Luck = z.object({ misses: count, lastMoment: time }).strict();
export type Luck = z.infer<typeof Luck>;

export const SkillXp = z.object({ xp: count, part: z.number().int().min(1).max(999).optional() }).strict();
export type SkillXp = z.infer<typeof SkillXp>;

export const State = z
  .object({
    seed: z.number().int().min(0).max(0xffffffff),
    /** The time the state has been advanced to. */
    clock: time,
    /** The last real input; lanes run until lastSeen plus the away cap. */
    lastSeen: time,
    /** The fire burns while the clock is before this. */
    fireUntil: time,
    /** When the fire was last lit from cold: it has burned without going out since (its heat). */
    fireSince: time.optional(),
    /** How long the fire burned in each hour ("2026-11-20T02"), the last two days of hours (session 156);
     *  older saves have none. */
    fireLog: z.record(z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}$/), count).optional(),
    lanes: z.object(Object.fromEntries(LANE_IDS.map((l) => [l, Lane])) as Record<LaneId, typeof Lane>).strict(),
    items: z.record(name, count),
    /** XP by skill. `part` carries thousandths of an XP, so bonuses like +15% are exact over time. */
    skills: z.record(name, SkillXp),
    /** Completions of each action ("feature:id"); mastery steps are derived from these. */
    mastery: z.record(z.string().max(129), count),
    luck: Luck,
    /** When each find was first found: the collection log. */
    found: z.record(name, time),
    /** Each feature's own state, checked by that feature's schema (session 3). */
    features: z.record(name, z.unknown()),
  })
  .strict()
  .refine((s) => s.lastSeen <= s.clock, 'the last input cannot be later than the clock');
export type State = z.infer<typeof State>;

export const RequestRecord = z.object({ id: z.string().min(1).max(64), at: time, result: z.unknown() }).strict();
export type RequestRecord = z.infer<typeof RequestRecord>;
/** How many recent request ids a save remembers, so a retry or double click does nothing twice. */
export const REMEMBERED_REQUESTS = 50;

export const SaveDoc = z
  .object({
    version: z.literal(SAVE_VERSION),
    state: State,
    requests: z.array(RequestRecord).max(REMEMBERED_REQUESTS),
  })
  .strict();
export type SaveDoc = z.infer<typeof SaveDoc>;
