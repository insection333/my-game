// The goals that follow First steps (GAME_DESIGN.md section 11): three short goals, each sized to 10–15
// minutes of the player's pace in one lane (the lanes' own work first, since session 18) and paying about 10 minutes of that lane's gold; a daily
// goal of about 40 minutes of play paying about an hour's gold; and milestones. Choices are drawn from
// the save's seed and a count, so the server and the page make the same goal.
import { countOf, LANE_IDS, seeded, xpOf, type State } from '@idle-clash/kernel';
import { findsIn, skillActions } from '../shared/catalog.ts';
import { styleOf } from '../shared/combat/state.ts';
import { xpBonusPct } from '../shared/complete.ts';
import { doneCount } from '../shared/given.ts';
import { masteryOf } from '../shared/skill.ts';
import { totalLevel } from '../shared/standing.ts';
import { MILESTONES, type Milestone } from './content.ts';
import { bestIn, earning, nice, paces, type Pace } from '../shared/pace.ts';
import { dayOf, type DailyGoal, type GoalsState, type ShortGoal } from './state.ts';

/** A round number for a target or a reward (7, 15, 60, 340, 12,300), and the gold a second the player earns. */
export { earning, nice };

const SHORT_S = 12.5 * 60;
const SHORT_PAY_S = 10 * 60;
const DAILY_S = 40 * 60;
/** What a goal asking for work the lanes are not doing pays, against one that follows them (session 306). */
export const CHANGE_PAY = 1.5;

/** Skills the player has trained, each with its best pace (Hitpoints rises with a style, so not alone). */
function trained(state: State, list: readonly Pace[]): Pace[] {
  const skills = [...new Set(list.map((p) => p.skill))].filter((s) => xpOf(state, s) > 0);
  return skills.flatMap((s) => bestIn(list, s) ?? []);
}

/** Whether the player holds what a pace's work takes, `times` over, and the key it keeps (a fight takes
 *  nothing): a change of pace
 *  or a day's swap whose Start is refused for want of an ingredient is no choice (session 311). */
function heldFor(state: State, p: Pace, times: number): boolean {
  const a = skillActions()
    .filter((k) => k.feature === p.action.feature)
    .flatMap((k) => k.actions)
    .find((x) => x.id === p.action.id);
  return (
    (a?.takes ?? []).every((g) => countOf(state, g.item) >= g.count * times) &&
    (a?.needs ?? []).every((n) => countOf(state, n.item) > 0)
  );
}
const shortTarget = (p: Pace) => Math.max(5, nice(SHORT_S / p.secondsEach));

/** The work in the player's lanes, as paces (an expedition, which is no single action, aside); with
 *  `allDay`, only the lanes that keep working while the player is away (not the fire's). */
function atWork(state: State, list: readonly Pace[], allDay = false): Pace[] {
  const lanes = allDay ? LANE_IDS.filter((l) => l !== 'gathering2') : LANE_IDS;
  const running = lanes.flatMap((l) => {
    const a = state.lanes[l].current?.action;
    return a ? [`${a.feature}:${a.id}`] : [];
  });
  return list.filter((p) => running.includes(`${p.action.feature}:${p.action.id}`));
}

/** The next short goal: the work of a lane that has none yet, so the player's own play finishes it;
 *  when every lane's work has one, a trained skill not already asked for, its best action. */
/** What a second of the player's time is worth (session 24): the best gold among their work that makes
 *  gold from nothing, gathering and fights. Every goal pays by it, so ten minutes are worth the same in
 *  any lane: an artisan's work adds little to its ingredients' worth (Cooking's none), and its goals once
 *  paid next to nothing. */

/** Completions a goal asks of a skill the player tries for the first time. */
export const TRY_COUNT = 5;

/** Skills with work of their own the player has never trained, whose first action they could do now
 *  `TRY_COUNT` times (what it takes is held), as paces. */
function untried(state: State, list: readonly Pace[]): Pace[] {
  return skillActions().flatMap((s) => {
    if (xpOf(state, s.skill) > 0) return [];
    const first = [...s.actions].filter((a) => a.seconds).sort((a, b) => a.level - b.level)[0];
    if (!first || (first.takes ?? []).some((g) => countOf(state, g.item) < g.count * TRY_COUNT)) return [];
    return list.filter((p) => p.action.feature === s.feature && p.action.id === first.id);
  });
}

export function makeShort(state: State, g: GoalsState, now: number): ShortGoal | null {
  const list = paces(state);
  // One short goal at a time invites the player to try a skill they have never trained.
  const newSkills = g.short.some((s) => s.tries) ? [] : untried(state, list);
  if (newSkills.length) {
    const p = newSkills[Math.floor(seeded(state.seed)('goals', g.made) * newSkills.length)];
    return {
      id: `short-${g.made}`,
      kind: 'count',
      action: p.action,
      skill: p.skill,
      lane: p.lane,
      target: TRY_COUNT,
      base: p.work,
      reward: Math.max(10, nice(earning(list) * SHORT_PAY_S)),
      at: now,
      tries: true,
    };
  }
  const asked = new Set(g.short.map((s) => `${s.action.feature}:${s.action.id}`));
  const working = atWork(state, list);
  const lanes = working.filter((p) => !asked.has(`${p.action.feature}:${p.action.id}`));
  const options = trained(state, list);
  if (!options.length && !lanes.length) return null;
  const busy = new Set(g.short.map((s) => s.skill));
  // A change of pace (session 306): beside a goal the lanes already work at, one at a time asks for a trained
  // skill no lane works at, for half again the cache, so the ladder holds a choice and not only a payslip.
  const away = new Set(working.map((p) => p.skill));
  const doable = list.filter((p) => heldFor(state, p, shortTarget(p)));
  const change = options
    .filter((p) => !away.has(p.skill) && !busy.has(p.skill))
    .flatMap((p) => bestIn(doable, p.skill) ?? []);
  // Made once every lane's work has a goal, or as the third at the latest.
  const due = g.short.length === 2 || (g.short.length > 0 && !lanes.length);
  if (due && !g.short.some((s) => s.tries || s.change) && change.length) {
    const p = change[Math.floor(seeded(state.seed)('goals-change', g.made) * change.length)];
    return {
      id: `short-${g.made}`,
      kind: 'count',
      action: p.action,
      skill: p.skill,
      lane: p.lane,
      target: shortTarget(p),
      base: p.work,
      reward: Math.max(15, nice(earning(list) * SHORT_PAY_S * CHANGE_PAY)),
      at: now,
      change: true,
    };
  }
  const fresh = options.filter((p) => !busy.has(p.skill));
  const pool = lanes.length ? lanes : fresh.length ? fresh : options;
  const r = seeded(state.seed);
  const p = pool[Math.floor(r('goals', g.made) * pool.length)];
  const reward = nice(earning(list) * SHORT_PAY_S);
  const base = {
    id: `short-${g.made}`,
    action: p.action,
    skill: p.skill,
    lane: p.lane,
    reward: Math.max(10, reward),
    at: now,
    ...(lanes.length ? { follows: true } : {}),
  };
  // The next mastery step, when it is 8 to 18 minutes away, makes a goal of its own.
  const left = p.nextStep ? (p.nextStep.at - p.done) * p.secondsEach : Infinity;
  if (p.nextStep && left >= 8 * 60 && left <= 18 * 60 && r('goals', g.made + 0.5) < 0.5)
    return { ...base, kind: 'mastery', target: p.nextStep.step, base: p.done };
  return { ...base, kind: 'count', target: Math.max(5, nice(SHORT_S / p.secondsEach)), base: p.work };
}

/** Today's daily goal: about 40 minutes of XP in a skill at work in a lane that keeps working all day
 *  (or, with the lanes idle, any trained skill). Since session 55 the 40 minutes are reckoned at the
 *  player's lasting gains on that skill (marks, its relic, the steading, the edict, a Path), so a
 *  veteran's day is not quicker for them; the fire's heat, which burns only while tended, is left out. */
export function makeDaily(state: State, now: number): DailyGoal | null {
  const list = paces(state);
  const working = new Set(atWork(state, list, true).map((p) => p.skill));
  // A Combat lane on a run, a boss or the Deep trains the style worn (session 226).
  const style = state.lanes.combat.current?.action.feature === 'expeditions' ? styleOf(state) : null;
  if (style) working.add(style);
  const all = trained(state, list);
  const options = all.some((p) => working.has(p.skill)) ? all.filter((p) => working.has(p.skill)) : all;
  if (!options.length) return null;
  const day = dayOf(now);
  const r = seeded(state.seed);
  return dailyOf(
    state,
    list,
    options[Math.floor(r('daily', Number(day.replaceAll('-', ''))) * options.length)],
    now,
    1,
  );
}

/** Today's other goal (session 306): a trained skill no lane works at all day, for half again the cache; the
 *  day's goal may be swapped for it once. Null when every trained skill is at work. */
export function dailySwap(state: State, d: DailyGoal, now: number): DailyGoal | null {
  if (d.swapped || d.claimed || d.day !== dayOf(now)) return null;
  const list = paces(state);
  const working = new Set(atWork(state, list, true).map((p) => p.skill));
  const style = state.lanes.combat.current?.action.feature === 'expeditions' ? styleOf(state) : null;
  if (style) working.add(style);
  // Its best work held for the day's forty minutes, which its Start begins (session 311).
  const options = trained(state, list).filter(
    (p) => !working.has(p.skill) && p.skill !== d.skill && heldFor(state, p, Math.ceil(DAILY_S / p.secondsEach)),
  );
  if (!options.length) return null;
  const p = options[Math.floor(seeded(state.seed)('daily-swap', Number(d.day.replaceAll('-', ''))) * options.length)];
  return { ...dailyOf(state, list, p, now, CHANGE_PAY), swapped: true };
}

function dailyOf(state: State, list: readonly Pace[], p: Pace, now: number, pay: number): DailyGoal {
  const day = dayOf(now);
  const lasting = 1 + xpBonusPct(state, p.skill, findsIn(p.skill), now, 0, false) / 100;
  const xpPerS = (p.xpEach * lasting) / p.secondsEach;
  return {
    day,
    skill: p.skill,
    target: nice(xpPerS * DAILY_S),
    base: xpOf(state, p.skill),
    reward: nice(earning(list) * 3600 * pay),
    claimed: false,
  };
}

/** How far a short goal has come: completions since it began, or the mastery reached. */
export function shortProgress(state: State, s: ShortGoal): { now: number; of: number } {
  const key = `${s.action.feature}:${s.action.id}`;
  // The work done since, not what a Rare find gave (session 324).
  return s.kind === 'count'
    ? { now: Math.max(0, Math.min(s.target, doneCount(state, key) - s.base)), of: s.target }
    : { now: Math.min(s.target, masteryOf(state, key)), of: s.target };
}

export const dailyProgress = (state: State, d: DailyGoal) => ({
  now: Math.min(d.target, Math.floor(xpOf(state, d.skill) - d.base)),
  of: d.target,
});

/** The daily goal the ladder holds now: today's, or an earlier day's that was done (while the player was
 *  away) and waits to be paid; an earlier day's left undone has gone. */
export function currentDaily(state: State, d: DailyGoal | null, now: number): DailyGoal | null {
  if (!d) return null;
  if (d.day === dayOf(now)) return d;
  const p = dailyProgress(state, d);
  return !d.claimed && p.now >= p.of ? d : null;
}

export function milestoneProgress(state: State, m: Milestone): { now: number; of: number } {
  switch (m.kind) {
    case 'total':
      return { now: Math.min(m.level, totalLevel(state)), of: m.level };
    case 'forged': {
      const made = Object.keys(state.mastery).some(
        (k) => k.startsWith(`smithing:${m.metal}-`) && doneCount(state, k) > 0,
      );
      return { now: made ? 1 : 0, of: 1 };
    }
    case 'log':
      return { now: Math.min(m.count, Object.keys(state.found).length), of: m.count };
    case 'mastery': {
      const best = Math.max(0, ...Object.keys(state.mastery).map((k) => masteryOf(state, k)));
      return { now: Math.min(m.step, best), of: m.step };
    }
  }
}

/** The milestones reached and not yet claimed (session 268): the Hearth shows one at a time, and claiming it
 *  brings the next forward, so a player back with four reached saw one Claim and pressed it four times. */
export function milestonesReady(state: State, g: GoalsState): number {
  return MILESTONES.filter((m) => {
    if (g.milestones.includes(m.id)) return false;
    const p = milestoneProgress(state, m);
    return p.now >= p.of;
  }).length;
}

/** The milestone to show: the nearest to done among those not yet claimed. */
export function nextMilestone(state: State, g: GoalsState): Milestone | null {
  const open = MILESTONES.filter((m) => !g.milestones.includes(m.id));
  const share = (m: Milestone) => {
    const p = milestoneProgress(state, m);
    return p.now / p.of;
  };
  return open.reduce<Milestone | null>((a, b) => (!a || share(b) > share(a) ? b : a), null);
}
