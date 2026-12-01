// Goals' routes: claiming a goal (a first step, a short goal, today's daily goal or a milestone) and
// refreshing the ladder (making the short goals it lacks and today's daily goal, once an earlier day's
// goal done while away has been paid). Pure: each takes the
// state and returns a new one, an answer and the events to announce.
import { give, LANE_IDS, noteMoment, queueOf, type ActionRef, type GameEvent, type State } from '@idle-clash/kernel';
import { cacheFor, openCache, type Cache } from './cache.ts';
import { FIRST_STEPS, MILESTONES } from './content.ts';
import { firstStepsDone, isDone, payFirst } from './first-steps.ts';
import {
  currentDaily,
  dailyProgress,
  dailySwap,
  makeDaily,
  makeShort,
  milestoneProgress,
  shortProgress,
} from './ladder.ts';
import { dailyName, milestoneName, shortName } from './ladder-view.ts';
import { dayOf, goalsOf, setGoals, type GoalsState, type ShortGoal } from './state.ts';
import { noteSeasonGoal, openSeason, seasonUnseen } from '../shared/season-state.ts';
import { isOpen, openingsUnread, sayOpenings, unsaid } from '../shared/openings.ts';
import { currentWeek, makeWeek, swapTask, weekDone, weekOf } from './week.ts';
import { weekName } from './week-view.ts';

export type ClaimResult = { ok: true } | { ok: false; reason: 'unknown' | 'notDone' };
type Answer<R> = { state: State; result: R; events: GameEvent[] };
const refused = (state: State, reason: 'unknown' | 'notDone'): Answer<ClaimResult> => ({
  state,
  result: { ok: false, reason },
  events: [],
});

/** The ladder after First steps, filled: three short goals and today's daily goal. */
function filled(state: State, g: GoalsState, now: number): GoalsState {
  if (!FIRST_STEPS.every((s) => g.claimed.includes(s.id))) return g;
  let next = retired(state, g, now);
  while (next.short.length < 3) {
    const made = makeShort(state, next, now);
    if (!made) break;
    next = { ...next, short: [...next.short, made], made: next.made + 1 };
  }
  if (!currentDaily(state, next.daily, now) || (next.daily?.claimed && next.daily.day !== dayOf(now))) {
    const daily = makeDaily(state, now);
    if (daily) next = { ...next, daily };
  }
  // The week's contract (session 172): made once the day's goal can be, kept until claimed or its week ends;
  // opened at total level 50 since session 305.
  if (
    isOpen(state, 'contract') &&
    (!currentWeek(state, next.week, now) || (next.week?.claimed && next.week.week !== weekOf(now)))
  ) {
    const week = makeWeek(state, now);
    if (week) next = { ...next, week };
  }
  return next;
}

/** Short goals no lane works at are retired (stale), to make way for the lanes' work; a goal from before
 *  session 18, which has no time, takes this moment as its own. */
function retired(state: State, g: GoalsState, now: number): GoalsState {
  const short = g.short.map((s) => (s.at === undefined ? { ...s, at: now } : s)).filter((s) => !stale(state, s, now));
  const same = short.length === g.short.length && short.every((s, i) => s.at === g.short[i].at);
  return same ? g : { ...g, short };
}
const DAY_MS = 24 * 3600_000;

/** A short goal no lane is working at: one made for a lane's work goes as soon as a lane of its kind
 *  turns to other work (a lane standing idle, out of ore say, keeps it for the player to take up
 *  again); any other, and one whose lanes stay idle, after a day. Never one done, which waits to be claimed, nor
 *  one whose work a lane runs; one whose work a lane has in hand, to come or feeding what it runs, waits a day
 *  (session 317: a lane told "smelt, then forge" turns between the two all day, session 316, and each half's goal
 *  went whenever it stood on the other). */
function stale(state: State, s: ShortGoal, now: number): boolean {
  const p = shortProgress(state, s);
  if (p.now >= p.of) return false;
  const same = (a: ActionRef | null | undefined) => a?.feature === s.action.feature && a.id === s.action.id;
  const at = (l: (typeof LANE_IDS)[number]) => state.lanes[l].current?.action;
  if (LANE_IDS.some((l) => same(at(l)))) return false;
  // Work to come or feeding what runs keeps its goal from the lane's turn, but a day at most (session 318: a Next
  // queued behind gathering, which never runs dry, held its goal's place for good).
  const inHand = LANE_IDS.some((l) => queueOf(state.lanes[l]).some(same) || same(state.lanes[l].feeder));
  const kin = LANE_IDS.filter((l) => l === s.lane || (s.lane === 'gathering' && l === 'gathering2'));
  if (!inHand && s.follows === true && kin.some((l) => at(l) !== undefined)) return true;
  return s.at !== undefined && now - s.at >= DAY_MS;
}

/** Whether the ladder lacks a goal or holds one to retire (asked on every draw, so it stays cheap). */
export function needsRefresh(state: State, now: number): boolean {
  const g = goalsOf(state);
  return (
    // The openings are first read on the first visit, First steps or not (session 311), so a newcomer is
    // told of what opens however late they finish them; only a save from before session 305 reads them later.
    openingsUnread(state) ||
    (firstStepsDone(state) &&
      (seasonUnseen(state, now) ||
        unsaid(state).length > 0 ||
        g.short.length < 3 ||
        !currentDaily(state, g.daily, now) ||
        (g.daily?.claimed === true && g.daily.day !== dayOf(now)) ||
        (isOpen(state, 'contract') && !currentWeek(state, g.week, now) && makeWeek(state, now) !== null) ||
        (g.week?.claimed === true && g.week.week !== weekOf(now)) ||
        g.short.some((s) => s.at === undefined || stale(state, s, now))))
  );
}

export function refresh(state: State, now: number): Answer<{ ok: true }> {
  const g = goalsOf(state);
  if (!firstStepsDone(state)) {
    if (!openingsUnread(state)) return { state, result: { ok: true }, events: [] };
    const out = structuredClone(state);
    return { state: out, result: { ok: true }, events: sayOpenings(out, now) };
  }
  const next = filled(state, g, now);
  if (next === g && !seasonUnseen(state, now) && !openingsUnread(state) && !unsaid(state).length)
    return { state, result: { ok: true }, events: [] };
  const out = structuredClone(state);
  setGoals(out, next);
  // A new season is said on the first visit in it, as its first day's goal is made (session 166); a system
  // the player's total level opens, as it opens (session 305).
  const season = openSeason(out, now);
  const opened = sayOpenings(out, now);
  return { state: out, result: { ok: true }, events: [...(season ? [season] : []), ...opened] };
}

/** Claims a finished goal: its reward, a moment, and the goal marked done. Claiming twice does nothing. */
export function claim(state: State, goal: string, now: number): Answer<ClaimResult> {
  const g = goalsOf(state);
  const out = structuredClone(state);
  let next: GoalsState;
  let name: string | undefined;
  let cache: Cache | undefined;
  const step = FIRST_STEPS.find((s) => s.id === goal);
  const short = g.short.find((s) => s.id === goal);
  const milestone = MILESTONES.find((m) => `m-${m.id}` === goal);
  if (step) {
    if (g.claimed.includes(goal)) return { state, result: { ok: true }, events: [] };
    if (!isDone(state, step)) return refused(state, 'notDone');
    payFirst(out, step);
    next = { ...g, claimed: [...g.claimed, goal] };
  } else if (short) {
    const p = shortProgress(state, short);
    if (p.now < p.of) return refused(state, 'notDone');
    cache = cacheFor(state, short.reward, g.opened);
    openCache(out, cache);
    name = shortName(short);
    next = { ...g, short: g.short.filter((s) => s !== short), opened: g.opened + 1 };
  } else if (goal === 'daily' && g.daily && currentDaily(state, g.daily, now)) {
    if (g.daily.claimed) return { state, result: { ok: true }, events: [] };
    const p = dailyProgress(state, g.daily);
    if (p.now < p.of) return refused(state, 'notDone');
    cache = cacheFor(state, g.daily.reward, g.opened);
    openCache(out, cache);
    name = dailyName(g.daily, now);
    next = { ...g, daily: { ...g.daily, claimed: true }, opened: g.opened + 1 };
  } else if (goal === 'week' && g.week && currentWeek(state, g.week, now)) {
    if (g.week.claimed) return { state, result: { ok: true }, events: [] };
    if (!weekDone(state, g.week)) return refused(state, 'notDone');
    cache = cacheFor(state, g.week.reward, g.opened);
    openCache(out, cache);
    name = weekName(g.weeks + 1);
    next = { ...g, week: { ...g.week, claimed: true }, opened: g.opened + 1, weeks: g.weeks + 1 };
  } else if (milestone && !g.milestones.includes(milestone.id)) {
    const p = milestoneProgress(state, milestone);
    if (p.now < p.of) return refused(state, 'notDone');
    give(out, 'gold', milestone.reward);
    name = milestoneName(milestone);
    next = { ...g, milestones: [...g.milestones, milestone.id] };
  } else return refused(state, 'unknown');
  setGoals(out, filled(out, next, now));
  // A short goal, a day's goal or a week's counts towards the season's deeds (session 166).
  if (cache) noteSeasonGoal(out, now);
  noteMoment(out, now);
  return {
    state: out,
    result: { ok: true },
    events: [{ type: 'goalDone', at: now, goal, ...(name ? { name } : {}), ...(cache ? { cache } : {}) }],
  };
}

/** Swaps today's goal for a skill no lane works at, for half again the cache, once a day (session 306). */
export function swapDaily(state: State, now: number): Answer<{ ok: boolean }> {
  const g = goalsOf(state);
  const d = currentDaily(state, g.daily, now);
  const p = d && dailyProgress(state, d);
  const next = d && p && p.now < p.of ? dailySwap(state, d, now) : null;
  if (!next) return { state, result: { ok: false }, events: [] };
  const out = structuredClone(state);
  setGoals(out, { ...g, daily: next });
  return { state: out, result: { ok: true }, events: [] };
}

/** Swaps one of the week's tasks for another, once a week (session 172). */
export function swap(state: State, index: number, now: number): Answer<{ ok: boolean }> {
  const g = goalsOf(state);
  const w = currentWeek(state, g.week, now);
  const next = w && w.week === weekOf(now) ? swapTask(state, w, index, now) : null;
  if (!next) return { state, result: { ok: false }, events: [] };
  const out = structuredClone(state);
  setGoals(out, { ...g, week: next });
  return { state: out, result: { ok: true }, events: [] };
}

/** Every goal ready to claim, claimed at one press (session 242): each as its own Claim would, in the order the
 *  Hearth lists them, so each says its moment and the moments fold under the first; and what claiming brings
 *  ready in turn (First steps done open the ladder, whose milestone may be done already), a few rounds at most. */
export function claimAll(
  state: State,
  readyIn: (state: State) => string[],
  now: number,
): Answer<{ ok: boolean; count: number }> {
  let out = state;
  const events: GameEvent[] = [];
  let count = 0;
  // A round for each milestone that may wait behind the one shown (session 268), and a few more.
  for (let round = 0; round < MILESTONES.length + 4; round++) {
    let claimed = 0;
    for (const goal of readyIn(out)) {
      const r = claim(out, goal, now);
      if (!r.result.ok) continue;
      out = r.state;
      events.push(...r.events);
      claimed++;
    }
    count += claimed;
    if (!claimed) break;
  }
  return { state: out, result: { ok: count > 0, count }, events };
}
