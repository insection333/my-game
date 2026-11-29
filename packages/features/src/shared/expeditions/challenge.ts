// A boss's challenge (session 307, the fun plan of 30 November). A boss fought in the lane once a day became a
// press, not a fight: two years in the review sheets' bosses read "Easy, beaten 420 times". Once a boss is
// beaten, it can be fought at a challenge level, from 1 to 10, each opened by beating the one below: each level
// gives it a quarter more health and a tenth harder hits, and pays a tenth more gold and marks. More pay for more
// risk, at less than the risk's cost in food and time (a fight lost pays nothing, and spends the day's fight), so
// it is a choice of pride and a little more, not a better farm; find chances are not touched.
import type { State } from '@idle-clash/kernel';
import type { Boss } from './data.ts';
import { expeditionsOf } from './state.ts';

export const CHALLENGE = { MAX: 10, HP: 0.25, HIT: 0.1, PAY: 0.1 } as const;

const levelIn = (rec: Record<string, number> | undefined, id: string): number =>
  rec && Object.hasOwn(rec, id) ? rec[id] : 0;

/** The level the player has set a boss to (0: as it comes). */
export const challengeOf = (state: State, id: string): number => levelIn(expeditionsOf(state).challenge, id);

/** The highest level the player has beaten a boss at (0: none yet). */
export const bestChallenge = (state: State, id: string): number => levelIn(expeditionsOf(state).challenged, id);

/** Whether a boss can be challenged: once it has been beaten. */
export const challengeOpen = (state: State, id: string): boolean => {
  const wins = expeditionsOf(state).wins;
  return Object.hasOwn(wins, id) && wins[id] > 0;
};

/** The highest level the player may set a boss to: one above the best beaten. */
export const challengeTop = (state: State, id: string): number =>
  challengeOpen(state, id) ? Math.min(CHALLENGE.MAX, bestChallenge(state, id) + 1) : 0;

/** A boss at a challenge level. */
export function challenged(boss: Boss, level: number): Boss {
  if (level <= 0) return boss;
  return {
    ...boss,
    hp: Math.round(boss.hp * (1 + CHALLENGE.HP * level)),
    maxHit: Math.round(boss.maxHit * (1 + CHALLENGE.HIT * level)),
    gold: Math.round(boss.gold * (1 + CHALLENGE.PAY * level)),
    marks: Math.round(boss.marks * (1 + CHALLENGE.PAY * level)),
  };
}

/** A boss as the player fights it in the lane: at the level they set. */
export const asSet = (state: State, boss: Boss): Boss => challenged(boss, challengeOf(state, boss.id));
