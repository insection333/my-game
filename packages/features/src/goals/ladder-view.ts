// The Hearth's rows for the goals after First steps: three short goals, today's daily goal and the
// nearest milestone, each with its progress, reward and one button.
import { dayTurns, fmt, t } from '@idle-clash/content';
import type { State } from '@idle-clash/kernel';
import { combatOf } from '../shared/combat/state.ts';
import type { Milestone } from './content.ts';
import { currentDaily, dailyProgress, dailySwap, milestoneProgress, nextMilestone, shortProgress } from './ladder.ts';
import { bestIn, paces } from '../shared/pace.ts';
import { dayOf, goalsOf, type DailyGoal, type ShortGoal } from './state.ts';
import { cannotStart, inLane, lacking, needsWords, startCommand, workingIn, type GoalRow } from './view.ts';
import { currentWeek } from './week.ts';
import { weekRow } from './week-view.ts';

const gold = (n: number) => t('goals.reward.gold', { amount: fmt.int(n) });
/** Short goals and the daily goal pay in a supply cache worth about their gold; milestones in gold. */
const cache = (n: number) => t('goals.reward.cache', { amount: fmt.int(n) });
const of = (p: { now: number; of: number }) => t('goals.count', { now: fmt.int(p.now), of: fmt.int(p.of) });
const actionName = (a: { feature: string; id: string }) => t(`action.${a.feature}.${a.id}`);

function row(
  id: string,
  name: string,
  reward: number,
  p: { now: number; of: number },
  todo: () => Pick<GoalRow, 'button' | 'note' | 'state'>,
  paysIn: 'gold' | 'cache' = 'cache',
): GoalRow {
  const words = paysIn === 'cache' ? cache(reward) : gold(reward);
  const base = { id, name, reward: words, count: of(p), progress: p.of ? p.now / p.of : 0 };
  if (p.now >= p.of)
    return {
      ...base,
      state: 'ready',
      button: {
        label: paysIn === 'cache' ? t('goals.openCache') : t('goals.claim', { reward: gold(reward) }),
        claim: id,
      },
      note: null,
    };
  return { ...base, ...todo() };
}

export const shortName = (s: ShortGoal) =>
  s.kind === 'count'
    ? t(s.tries ? 'goal.short.try' : 'goal.short.count', {
        skill: t(`skill.${s.skill}`),
        action: actionName(s.action),
        count: fmt.int(s.target),
      })
    : t('goal.short.mastery', { action: actionName(s.action), step: fmt.int(s.target) });

/** A daily goal's words: "today" on its day; one done and kept unclaimed past it says it was an earlier
 *  day's (session 157: a month later it still said "today"). */
export const dailyName = (d: DailyGoal, now: number) =>
  t(d.day === dayOf(now) ? 'goal.daily' : 'goal.dailyPast', { xp: fmt.int(d.target), skill: t(`skill.${d.skill}`) });

function shortRow(state: State, now: number, s: ShortGoal): GoalRow {
  return row(s.id, shortName(s), s.reward, shortProgress(state, s), () => {
    const lane = workingIn(state, s.action);
    if (lane) return { state: 'working', button: null, note: inLane(lane) };
    if (s.lane === 'combat' && combatOf(state).worn.weapon === undefined)
      return { state: 'todo', button: null, note: t('stop.noWeapon') };
    // Its work's ingredients run out since it was made, or no room for what it makes (session 315): why, in place
    // of a refused Start.
    const why = cannotStart(state, s.action);
    if (why) return { state: 'todo', button: null, note: why };
    return {
      state: 'todo',
      button: { label: t('goals.start'), command: startCommand(state, now, s.action, s.lane) },
      // A change of pace says why it pays more (session 306).
      note: s.change ? t('goals.change') : null,
    };
  });
}

function dailyRow(state: State, now: number, d: DailyGoal): GoalRow {
  const name = dailyName(d, now);
  if (d.claimed)
    return {
      id: 'daily',
      name,
      reward: cache(d.reward),
      progress: 1,
      state: 'claimed',
      button: null,
      note: t('goals.doneToday', { back: dayTurns(now) }),
    };
  const shown = row('daily', name, d.reward, dailyProgress(state, d), () => {
    const all = paces(state);
    const top = bestIn(all, d.skill);
    // The best work it can do now (session 315: a two-year player's best Runecraft was a stone whose key they did
    // not hold, and Start was refused); what the best lacks when none can be done.
    const best = bestIn(
      all.filter((p) => !lacking(state, p.action)),
      d.skill,
    );
    const lane = (top && workingIn(state, top.action)) || (best && workingIn(state, best.action));
    if (lane) return { state: 'working', button: null, note: inLane(lane) };
    if (!best) {
      const short = top && lacking(state, top.action);
      return { state: 'todo', button: null, note: short ? needsWords(short) : null };
    }
    const why = cannotStart(state, best.action);
    if (why) return { state: 'todo', button: null, note: why };
    return {
      state: 'todo',
      button: { label: t('goals.start'), command: startCommand(state, now, best.action, best.lane) },
      note: null,
    };
  });
  // Once a day, the day's goal may be swapped for a skill no lane works at, for half again the cache (session
  // 306): offered, never asked, so a hands-off player's goal still finishes by itself.
  const alt = shown.state === 'ready' ? null : dailySwap(state, d, now);
  if (!alt) return shown;
  return {
    ...shown,
    alt: {
      text: t('goals.daily.alt', { goal: dailyName(alt, now), amount: fmt.int(alt.reward) }),
      route: { feature: 'goals', route: 'swapDaily', input: {} },
    },
  };
}

export const milestoneName = (m: Milestone) => {
  switch (m.kind) {
    case 'total':
      return t('goal.milestone.total', { level: fmt.int(m.level) });
    case 'forged':
      return t('goal.milestone.forged', { metal: t(`tier.metal.${m.tier}`).toLowerCase() });
    case 'log':
      return t('goal.milestone.log', { count: fmt.int(m.count) });
    case 'mastery':
      return t('goal.milestone.mastery', { step: fmt.int(m.step) });
  }
};

export function ladderRows(state: State, now: number): GoalRow[] {
  const g = goalsOf(state);
  const rows = g.short.map((s) => shortRow(state, now, s));
  const daily = currentDaily(state, g.daily, now);
  if (daily) rows.push(dailyRow(state, now, daily));
  const week = currentWeek(state, g.week, now);
  if (week) rows.push(weekRow(state, now, week));
  const m = nextMilestone(state, g);
  if (m)
    rows.push(
      row(
        `m-${m.id}`,
        milestoneName(m),
        m.reward,
        milestoneProgress(state, m),
        () => ({ state: 'todo', button: null, note: t('goals.milestone') }),
        'gold',
      ),
    );
  return rows;
}
