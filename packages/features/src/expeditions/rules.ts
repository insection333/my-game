// Expeditions' lane rules. A run (`expeditions:march`) repeats once a stage: each fight stage takes
// ten minutes, then the boss's fight as long as it plays; when the boss falls or wins, or the fighter
// retreats, the run comes home with its story; a run home with its boss beaten sets out again on a new route
// (session 239) unless the player turned that off or queued a Next, and otherwise the lane stops. A boss (`expeditions:troll-chief`)
// can also be fought alone once a day.
import type { ActionContext, ActionRules, GameEvent, StopReason } from '@idle-clash/kernel';
import { foeById, HITPOINTS, type Foe } from '../shared/combat/data.ts';
import { BOSSES, REGIONS, STAGE_MINUTES, type Boss, type Region } from '../shared/expeditions/data.ts';
import { bossOfRun, nextRoute } from './route.ts';
import { roundRules } from './round.ts';
import { DEEP_RULES } from './deep.ts';
import { expeditionsOf, RUN_FINDS, setExpeditions, type Last, type Run } from '../shared/expeditions/state.ts';
import { skillLevel } from '../shared/skill.ts';
import { fightBoss, playBoss, restedToday } from './boss.ts';
import { spendBoss } from '../shared/expeditions/bank.ts';
import { cacheAt, modsAt, playStage, stageCount } from './stage.ts';
import { steadingMarksPct } from '../shared/steading.ts';
import { seasonMarksPct } from '../shared/season.ts';
import { REALM_RULES } from './realm.ts';
import { unfit as unfitNow } from './fit.ts';
import { asSet, bestChallenge, challenged, challengeOf } from '../shared/expeditions/challenge.ts';

const unfit = (ctx: ActionContext, foe: Foe, gives: string[]): StopReason | null =>
  unfitNow(ctx.state, ctx.at, foe, gives);

const runOf = (ctx: ActionContext, region: Region): Run | null => {
  const run = expeditionsOf(ctx.state).run;
  return run && run.region === region ? run : null;
};

/** Brings a run home: its story as an event, a completed run counted by length when the boss fell, and
 *  the Watchtower's and the season's share of the run's marks on top (counted once, on the whole run, so no stage's
 *  few marks round it away). */
function home(ctx: ActionContext, run: Run, outcome: 'won' | 'lost' | 'retreated', finds: string[]) {
  const e = expeditionsOf(ctx.state);
  const key = String(run.hours);
  const runs = outcome === 'won' ? { ...e.runs, [key]: (Object.hasOwn(e.runs, key) ? e.runs[key] : 0) + 1 } : e.runs;
  const extra = Math.round((run.marks * (steadingMarksPct(ctx.state) + seasonMarksPct(ctx.at))) / 100);
  // Kept as said (session 74): the tab tells the last run until the next sets out.
  const last: Last = {
    at: ctx.at,
    region: run.region,
    hours: run.hours,
    road: run.road,
    boss: bossOfRun(run).id,
    outcome,
    cleared: run.cleared,
    stages: stageCount(run),
    marks: run.marks + extra,
    finds: [...finds],
  };
  setExpeditions(ctx.state, { ...e, marks: e.marks + extra, run: null, runs, last });
  ctx.emit({ type: 'expeditionDone', ...last });
  if (outcome === 'won' && e.again !== false && !ctx.state.lanes[ctx.lane].next) setOutAgain(ctx, run);
}

/** A run home with its boss beaten sets out again (session 239): a new route of the same length into the same
 *  region, by the same road where the fork offers it, else the fork's first. The lane then goes on with it as
 *  it goes on with any action, unless the fighter is not fit to. */
function setOutAgain(ctx: ActionContext, run: Run) {
  const route = nextRoute(ctx.state, run.region, run.hours);
  if (!route) return;
  const e = expeditionsOf(ctx.state);
  const road = route.roads.includes(run.road) ? run.road : route.roads[0];
  setExpeditions(ctx.state, {
    ...e,
    drawn: e.drawn + 1,
    run: { ...route, seq: e.drawn, road, at: 0, marks: 0, cleared: 0, finds: [] },
  });
}

/** The lane's events, with each new find also kept for the run's story. */
function noting(ctx: ActionContext, finds: string[]): ActionContext {
  return {
    ...ctx,
    roll: () => ctx.roll(),
    emit: (e: GameEvent) => {
      // Each find once, as the save keeps a run's record (state.ts): a long run finds the same
      // Uncommon things many times over.
      if (e.type === 'find' && !finds.includes(e.item) && finds.length < RUN_FINDS) finds.push(e.item);
      ctx.emit(e);
    },
  };
}

function runRules(region: Region): ActionRules {
  return {
    lane: 'combat',
    seeded: true,
    check: (ctx) => {
      const run = runOf(ctx, region);
      if (!run) return { code: 'expeditionHome' };
      if (run.at >= stageCount(run)) return unfit(ctx, bossOfRun(run), [bossOfRun(run).drop]);
      const foe = foeById(run.stages[run.at].foe)!;
      const cache = run.stages[run.at].after === 'cache' ? cacheAt(ctx.state, run) : null;
      return unfit(ctx, foe, [foe.drop, ...(cache ? [cache.item] : [])]);
    },
    duration: (ctx) => {
      const run = runOf(ctx, region);
      if (!run || run.at < stageCount(run)) return STAGE_MINUTES * 60_000;
      return (playBoss(ctx, bossOfRun(run), modsAt(run, run.at))?.seconds ?? 3) * 1000;
    },
    complete: (ctx) => {
      const run = runOf(ctx, region);
      if (!run) return false;
      const finds = [...run.finds];
      const c = noting(ctx, finds);
      if (run.at < stageCount(run)) {
        const { end, marks } = playStage(c, run);
        if (end === 'retreated') return void home(c, { ...run, finds }, 'retreated', finds);
        const e = expeditionsOf(ctx.state);
        const next = { ...run, at: run.at + 1, cleared: run.cleared + 1, marks: run.marks + marks, finds };
        // A run's twists are met as it fights its first stage (session 320: counted as it was laid down, a route
        // set out and given up again and again met every twist without a fight).
        const twists = run.at === 0 ? [...new Set([...e.twists, ...run.twists])].slice(-20) : e.twists;
        setExpeditions(ctx.state, { ...e, marks: e.marks + marks, twists, run: next });
        return;
      }
      const fought = fightBoss(c, bossOfRun(run), modsAt(run, run.at));
      home(c, { ...run, marks: run.marks + fought.marks }, fought.won ? 'won' : 'lost', finds);
    },
  };
}

function bossRules(boss: Boss): ActionRules {
  return {
    lane: 'combat',
    seeded: true,
    check: (ctx) => {
      if (skillLevel(ctx.state, HITPOINTS) < boss.hitpoints)
        return { code: 'hitpointsTooLow', detail: { level: boss.hitpoints } };
      if (restedToday(ctx.state, boss, ctx.at)) return { code: 'bossRested' };
      return unfit(ctx, boss, [boss.drop]);
    },
    // At the challenge level the player set (session 307).
    duration: (ctx) => (playBoss(ctx, asSet(ctx.state, boss), [])?.seconds ?? 3) * 1000,
    complete: (ctx) => {
      const before = expeditionsOf(ctx.state).wins;
      const level = challengeOf(ctx.state, boss.id);
      const record = level > bestChallenge(ctx.state, boss.id);
      const fought = fightBoss(ctx, challenged(boss, level), []);
      const e = expeditionsOf(ctx.state);
      const spent = spendBoss(ctx.state, e, boss.id, ctx.at);
      setExpeditions(
        ctx.state,
        fought.won && record ? { ...spent, challenged: { ...spent.challenged, [boss.id]: level } } : spent,
      );
      // How it ended, said (session 72): a day's win paid and said nothing.
      ctx.emit({
        type: 'bossFought',
        at: ctx.at,
        boss: boss.id,
        won: fought.won,
        gold: fought.gold,
        drop: fought.won ? boss.drop : null,
        marks: fought.marks,
        first: fought.won && !Object.hasOwn(before, boss.id),
        ...(level ? { challenge: level, record: fought.won && record } : {}),
      });
    },
  };
}

const FIGHTS: Record<string, ActionRules> = {
  ...Object.fromEntries(BOSSES.map((b) => [b.id, bossRules(b)])),
  realm: REALM_RULES,
};

export const RULES: Record<string, ActionRules> = {
  ...Object.fromEntries(REGIONS.map((r) => [r, runRules(r)])),
  ...FIGHTS,
  // The day's bosses (session 239), each fought by its own rules.
  bosses: roundRules((id) => (Object.hasOwn(FIGHTS, id) ? FIGHTS[id] : undefined)),
  // The Deep (session 212).
  deep: DEEP_RULES,
};
