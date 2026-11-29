// Goals' own part of the save: the first steps and milestones claimed, the three short goals at hand,
// and today's daily goal. Each short goal and the daily goal keep where their count began (`base`),
// so progress is what was done since. Fields added in session 9 default, so older saves still read.
import type { State } from '@idle-clash/kernel';
import { z } from 'zod';
import { dropping, partReader } from '../shared/part.ts';

const Key = z.string().max(64);
const Ref = z.object({ feature: Key, id: Key }).strict();
const Count = z.number().int().nonnegative();

export const ShortGoal = z
  .object({
    id: Key,
    /** Complete an action `target` times, or reach mastery step `target` on it. */
    kind: z.enum(['count', 'mastery']),
    action: Ref,
    skill: Key,
    lane: z.enum(['gathering', 'artisan', 'combat']),
    target: Count,
    base: Count,
    reward: Count,
    /** When it was made (session 18): a goal that has not moved in a day is retired. Older saves' goals
     *  take the moment they are next read. */
    at: z.number().nonnegative().optional(),
    /** Made for the work a lane was doing (session 18): it goes when the lane turns to other work. */
    follows: z.boolean().optional(),
    /** An invitation to try a skill never trained (session 23): one at a time. */
    tries: z.boolean().optional(),
    /** A change of pace (session 306): a trained skill no lane works at, for half again the cache. One at a
     *  time, beside the lanes' own goals, so a goal asks for a choice the lanes will not make. */
    change: z.boolean().optional(),
  })
  .strict();
export type ShortGoal = z.infer<typeof ShortGoal>;

export const DailyGoal = z
  .object({
    /** The day it is for (UTC, 2026-10-21). */
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    skill: Key,
    target: Count,
    base: z.number().nonnegative(),
    reward: Count,
    claimed: z.boolean(),
    /** Swapped for a skill no lane works at (session 306), for half again the cache: once a day. */
    swapped: z.boolean().optional(),
  })
  .strict();
export type DailyGoal = z.infer<typeof DailyGoal>;

/** The week's contract (session 172, week.ts): four tasks, each with where its count began. */
export const WeekTask = z
  .object({
    kind: z.enum(['xp', 'count', 'boss', 'mastery']),
    /** The skill an XP task asks for. */
    skill: Key.optional(),
    /** The action a count task asks to be done. */
    action: z.object({ feature: Key, id: Key }).strict().optional(),
    target: Count,
    base: z.number().nonnegative(),
  })
  .strict();
export type WeekTask = z.infer<typeof WeekTask>;

export const WeekContract = z
  .object({
    /** The Monday the week began, UTC (2026-11-23). */
    week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    tasks: z.array(WeekTask).max(4),
    swapped: z.boolean(),
    claimed: z.boolean(),
    reward: Count,
  })
  .strict();
export type WeekContract = z.infer<typeof WeekContract>;

export const GoalsState = z
  .object({
    claimed: z.array(Key).max(200),
    short: z.array(ShortGoal).max(3).default([]),
    /** Short goals made so far: each new one draws its choice from this count. */
    made: Count.default(0),
    daily: DailyGoal.nullable().default(null),
    milestones: z.array(Key).max(100).default([]),
    /** Supply caches opened so far: each one's draw comes from this count (session 11). */
    opened: Count.default(0),
    /** The week's contract (session 172), and the weeks kept: counted, never taken away. */
    week: WeekContract.nullable().default(null),
    weeks: Count.default(0),
    /** The gifts opened lately (session 254), by the server's id, so one is never opened twice. */
    gifts: z.array(z.number().int().positive()).max(30).default([]),
    /** Of the caches opened, those a friend's gift brought (session 266): no goal done, so the season's
     *  ladder, which counts goals, leaves them out. */
    gifted: Count.default(0),
  })
  .strict();
export type GoalsState = z.infer<typeof GoalsState>;

export const goalsOf: (state: State) => GoalsState = partReader(
  'goals',
  GoalsState,
  {
    claimed: [],
    short: [],
    made: 0,
    daily: null,
    milestones: [],
    opened: 0,
    week: null,
    weeks: 0,
    gifts: [],
    gifted: 0,
  },
  dropping(GoalsState, 'gifts'),
);

export const setGoals = (state: State, g: GoalsState): void => {
  state.features.goals = g;
};

/** The UTC day a moment falls on, as the daily goal names it. */
export const dayOf = (at: number): string => new Date(at).toISOString().slice(0, 10);
