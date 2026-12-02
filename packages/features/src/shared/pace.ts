// The player's pace (shared since session 191, as the quartermaster pays by it too), as goals size themselves by it (GAME_DESIGN.md section 11): for every action open
// now, the seconds one completion takes, the gold it brings and the XP it earns. Skills come from the
// shared catalog and foes from shared/combat, so goals name no feature's code.
import { MASTERY_STEPS } from '@idle-clash/content';
import type { ActionRef, State } from '@idle-clash/kernel';
import { findsIn, itemOf, skillActions } from './catalog.ts';
import { xpBonusPct } from './complete.ts';
import { FOES } from './combat/data.ts';
import { oddsFor } from './combat/odds.ts';
import { fighterOf } from './combat/state.ts';
import { doneCount } from './given.ts';
import { actionModifiers, completionsFor, masteryOf, skillLevel } from './skill.ts';

export interface Pace {
  action: ActionRef;
  /** The skill it trains (a foe trains the worn weapon's style). */
  skill: string;
  lane: 'gathering' | 'artisan' | 'combat';
  secondsEach: number;
  goldEach: number;
  xpEach: number;
  /** Completions so far (mastery counts them), and the next mastery step's count. */
  done: number;
  /** The times it was done, without what Rare finds gave (a count goal's base, session 324). */
  work: number;
  nextStep: { step: number; at: number } | null;
}

const value = (list: readonly { item: string; count: number }[] | undefined) =>
  (list ?? []).reduce((n, g) => n + (itemOf(g.item)?.value ?? 0) * g.count, 0);

function doneOf(state: State, key: string) {
  const done = Object.hasOwn(state.mastery, key) ? state.mastery[key] : 0;
  const step = masteryOf(state, key);
  return {
    done,
    work: doneCount(state, key),
    nextStep:
      step < MASTERY_STEPS.length ? { step: step + 1, at: completionsFor(state, key, MASTERY_STEPS[step]) } : null,
  };
}

/** Every action open to the player now, with its pace. Foes count only when Easy or Fair. */
export function paces(state: State): Pace[] {
  const out: Pace[] = [];
  for (const s of skillActions()) {
    const level = skillLevel(state, s.skill);
    for (const a of s.actions) {
      if (a.level > level || !a.seconds || a.xp === undefined) continue;
      const m = actionModifiers(state, s.skill, s.ladder, s.feature, a.id);
      const takes = value(a.takes);
      out.push({
        action: { feature: s.feature, id: a.id },
        skill: s.skill,
        lane: takes > 0 ? 'artisan' : 'gathering',
        secondsEach: a.seconds / (1 + m.speed / 100),
        // An artisan's gold is what the work adds to its ingredients.
        goldEach: Math.max(1, value(a.gives) - takes),
        xpEach: a.xp,
        ...doneOf(state, `${s.feature}:${a.id}`),
      });
    }
  }
  const hp = skillLevel(state, 'hitpoints');
  for (const foe of FOES.filter((f) => f.hitpoints <= hp)) {
    const p = fighterOf(state, foe);
    const o = oddsFor(state, foe);
    if (!p || !o) break;
    if (o.verdict !== 'easy' && o.verdict !== 'fair') continue;
    out.push({
      action: { feature: 'combat', id: foe.id },
      skill: p.style,
      lane: 'combat',
      secondsEach: o.secondsPerFight,
      goldEach: foe.gold + (itemOf(foe.drop)?.value ?? 0),
      xpEach: (o.xpPerHour * o.secondsPerFight) / 3600,
      ...doneOf(state, `combat:${foe.id}`),
    });
  }
  return out;
}

/** The best pace in a skill: the most XP an hour among its open actions. */
export function bestIn(list: readonly Pace[], skill: string): Pace | undefined {
  return list
    .filter((p) => p.skill === skill)
    .reduce<Pace | undefined>((a, b) => (!a || b.xpEach / b.secondsEach > a.xpEach / a.secondsEach ? b : a), undefined);
}

/** XP a second at a pace with the player's lasting gains on its skill (marks, relic, steading, edict, Path,
 *  season; not the fire), as the day's goal and the week's are sized (session 326: the rivals' gap took the
 *  bare rate, saying a veteran's gap a third longer than their own work would close it). */
export function lastingRate(state: State, p: Pace, now: number): number {
  return (p.xpEach * (1 + xpBonusPct(state, p.skill, findsIn(p.skill), now, 0, false) / 100)) / p.secondsEach;
}

/** A round sum: a few significant figures, as rewards are said. */
export function nice(n: number): number {
  if (n < 20) return Math.max(1, Math.round(n));
  if (n < 100) return Math.round(n / 5) * 5;
  if (n < 1000) return Math.round(n / 10) * 10;
  const unit = 10 ** (Math.floor(Math.log10(n)) - 2);
  return Math.round(n / unit) * unit;
}

/** Gold a second at the player's best paying work outside the Artisan lane (or in it, with nothing else). */
export function earning(list: readonly Pace[]): number {
  const own = list.filter((p) => p.lane !== 'artisan');
  return Math.max(0, ...(own.length ? own : list).map((p) => p.goldEach / p.secondsEach));
}
