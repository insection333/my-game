// Goals that follow the lanes (found by the year's simulation, step 18): from the first month a
// player's own work rarely finished a short goal drawn at random from every skill they had trained, so
// the goals ladder fell silent. Short goals now follow what the lanes are doing (a suggestion only when
// every lane's work already has one), today's daily goal is a skill at work, and a goal that has not
// moved in a day is retired for a fresh one.
import { XP_TABLE } from '@idle-clash/content';
import { createEngine, HOUR, newState, seeded, type State } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { goals } from '../src/goals/index.ts';
import { goalsOf } from '../src/goals/state.ts';
import { workingIn } from '../src/goals/view.ts';
import { actionRegistry, FEATURES } from '../src/index.ts';

const T0 = Date.UTC(2026, 9, 28, 9);
const DAY = 24 * HOUR;
const engine = createEngine(actionRegistry(FEATURES, () => true));
const FIRST = [
  'chop-a-pine',
  'mine-copper-ore',
  'smelt-a-copper-bar',
  'forge-a-copper-sword',
  'wear-your-sword',
  'defeat-a-hollow-rat',
];
const levels = (l: Record<string, number>) =>
  Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { xp: XP_TABLE[v] }]));
const refresh = (s: State, now = T0) => goals.routes.refresh.run(s, {}, now).state;

/** A player a month in with every skill trained, chopping oak and smelting iron. */
function atWork(seed: number): State {
  const s: State = {
    ...newState(seed, T0),
    skills: levels({
      woodcutting: 31,
      mining: 30,
      fishing: 28,
      runecraft: 26,
      smithing: 30,
      cooking: 27,
      fletching: 25,
      melee: 30,
      archery: 22,
      magic: 24,
      hitpoints: 33,
    }),
    items: { 'iron-ore': 5000, 'iron-sword': 1, 'meat-pie': 500 },
    features: {
      goals: { claimed: FIRST },
      combat: { worn: { weapon: 'iron-sword' }, health: null, healthAt: T0, retreated: null },
    },
  };
  const rng = seeded(seed);
  const start = (st: State, lane: 'gathering' | 'artisan', feature: string, id: string) =>
    engine.command(st, T0, { type: 'start', lane, action: { feature, id } }, rng).state;
  return start(start(s, 'gathering', 'woodcutting', 'oak-tree'), 'artisan', 'smithing', 'iron-bar');
}

describe('goals that follow the lanes', () => {
  it("gives each lane's work a short goal, so the player's own play finishes them", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const short = goalsOf(refresh(atWork(seed))).short;
      const ids = short.map((g) => g.action.id);
      expect(ids, `seed ${seed}`).toContain('oak-tree');
      expect(ids, `seed ${seed}`).toContain('iron-bar');
    }
  });

  it('draws the daily goal from a skill at work in the lanes that keep working all day', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      // Mining in the fire's second lane goes when the player leaves and the fire goes out.
      const s = engine.command(
        atWork(seed),
        T0,
        { type: 'start', lane: 'gathering2', action: { feature: 'mining', id: 'iron-vein' } },
        seeded(seed),
      ).state;
      expect(['woodcutting', 'smithing'], `seed ${seed}`).toContain(goalsOf(refresh(s)).daily!.skill);
    }
  });

  it("turns a lane's goal to the lane's new work as soon as the lane turns", () => {
    const s = refresh(atWork(1));
    const oak = goalsOf(s).short.find((g) => g.action.id === 'oak-tree')!;
    // A minute in, the goal not yet done (one done waits to be claimed, session 317).
    const at = T0 + 60_000;
    const turned = engine.command(
      s,
      at,
      { type: 'start', lane: 'gathering', action: { feature: 'woodcutting', id: 'old-oak' } },
      seeded(1),
    ).state;
    const ids = goalsOf(refresh(turned, at)).short.map((g) => g.action.id);
    expect(ids).not.toContain('oak-tree');
    expect(ids).toContain('old-oak');
    expect(goalsOf(refresh(turned, at)).short.map((g) => g.id)).not.toContain(oak.id);
  });

  it("keeps a lane's goal while its lane stands idle (out of ore, say), for the player to take up again", () => {
    const s = refresh(atWork(1));
    const smelt = goalsOf(s).short.find((g) => g.action.id === 'iron-bar')!;
    const idle = { ...s, lanes: { ...s.lanes, artisan: { ...s.lanes.artisan, current: null } } };
    expect(goals.slots['hearth.goals']({ state: idle, now: T0 + HOUR }) as unknown).toMatchObject({ refresh: false });
    expect(goalsOf(refresh(idle, T0 + HOUR)).short.map((g) => g.id)).toContain(smelt.id);
    expect(goalsOf(refresh(idle, T0 + DAY + 1)).short.map((g) => g.id)).not.toContain(smelt.id);
  });

  // Session 317: a lane told "smelt, then forge" turns between its two works all day while away (session 316), so
  // a goal for either half was retired whenever the lane stood on the other, and one done while away went
  // unpaid if the player came back as the lane smelted.
  it('keeps a goal for work a lane has in hand (to come, or feeding what it runs), and a goal done', () => {
    let s = refresh(atWork(1));
    s = engine.command(
      s,
      T0,
      { type: 'queueNext', lane: 'artisan', action: { feature: 'smithing', id: 'iron-sword' } },
      seeded(1),
    ).state;
    const smelt = goalsOf(s).short.find((g) => g.action.id === 'iron-bar')!;
    // The lane on the sword, the bars feeding it: the smelting goal stays.
    const forging = {
      ...s,
      lanes: {
        ...s.lanes,
        artisan: {
          ...s.lanes.artisan,
          current: { action: { feature: 'smithing', id: 'iron-sword' }, startedAt: T0, endsAt: T0 + 60_000 },
          next: null,
          feeder: { feature: 'smithing', id: 'iron-bar' },
        },
      },
    };
    expect(goalsOf(refresh(forging, T0 + HOUR)).short.map((g) => g.id)).toContain(smelt.id);
    // Done, then the lane turned to other work by the player: it waits to be claimed.
    const done = { ...s, mastery: { ...s.mastery, 'smithing:iron-bar': smelt.base + smelt.target } };
    const turned = {
      ...done,
      lanes: {
        ...done.lanes,
        artisan: {
          ...done.lanes.artisan,
          current: { action: { feature: 'smithing', id: 'bronze-bar' }, startedAt: T0, endsAt: T0 + 60_000 },
          next: null,
        },
      },
    };
    expect(goalsOf(refresh(turned, T0 + HOUR)).short.map((g) => g.id)).toContain(smelt.id);
  });

  it('keeps a suggestion a day, then makes way for a fresh one', () => {
    const idle = refresh({ ...atWork(1), lanes: newState(1, T0).lanes });
    const [first] = goalsOf(idle).short;
    expect(goalsOf(refresh(idle, T0 + DAY / 2)).short.map((g) => g.id)).toContain(first.id);
    expect(goalsOf(refresh(idle, T0 + DAY + 1)).short.map((g) => g.id)).not.toContain(first.id);
  });
});

describe("a day's goal", () => {
  it('is paid on the next visit when it was done while the player was away, and then today’s is set', () => {
    const s = refresh(atWork(2));
    const daily = goalsOf(s).daily!;
    // Done overnight; the player is back the next morning.
    const done = { ...s, skills: { ...s.skills, [daily.skill]: { xp: daily.base + daily.target } } };
    const morning = refresh(done, T0 + DAY);
    expect(goalsOf(morning).daily).toMatchObject({ day: daily.day, claimed: false });
    const claimed = goals.routes.claim.run(morning, { goal: 'daily' }, T0 + DAY);
    expect(claimed.result).toEqual({ ok: true });
    expect(claimed.events?.[0]).toMatchObject({ type: 'goalDone', goal: 'daily' });
    expect(goalsOf(claimed.state).daily?.day).not.toBe(daily.day);
  });

  it('is replaced when it was not done by the next day', () => {
    const s = refresh(atWork(2));
    const daily = goalsOf(s).daily!;
    expect(goalsOf(refresh(s, T0 + DAY)).daily?.day).not.toBe(daily.day);
  });
});

// Session 318: a goal whose work is only queued is kept from a lane's turn (session 317), but not for ever: a Next
// queued behind gathering never starts (gathering never runs dry), and its goal held one of three slots for good.
describe('a goal for work only queued', () => {
  it('gives way after a day, as a goal no lane works at does', () => {
    let s = refresh(atWork(1));
    const smelt = goalsOf(s).short.find((g) => g.action.id === 'iron-bar')!;
    const queued = {
      ...s,
      lanes: {
        ...s.lanes,
        artisan: {
          ...s.lanes.artisan,
          current: { action: { feature: 'smithing', id: 'bronze-bar' }, startedAt: T0, endsAt: T0 + 60_000 },
          next: { feature: 'smithing', id: 'iron-bar' },
        },
      },
    };
    expect(goalsOf(refresh(queued, T0 + HOUR)).short.map((g) => g.id)).toContain(smelt.id);
    s = refresh(queued, T0 + 25 * HOUR);
    expect(goalsOf(s).short.map((g) => g.id)).not.toContain(smelt.id);
  });
});

// Session 317: a lane making copper bars for the copper sword it then forges (session 316) is at work on both, so
// a goal for either is in its lane; the sword's goal offered Start while the lane smelted for it, and the press
// broke the chain the player had set.
describe('a lane feeding its Next', () => {
  it('is at work on both halves', () => {
    const bar = { feature: 'smithing', id: 'copper-bar' };
    const sword = { feature: 'smithing', id: 'copper-sword' };
    const s = newState(1, T0);
    const lane = (current: typeof bar, next: typeof bar | null) => ({
      ...s,
      lanes: {
        ...s.lanes,
        artisan: {
          ...s.lanes.artisan,
          current: { action: current, startedAt: T0, endsAt: T0 + 5_000 },
          next,
          feeder: bar,
        },
      },
    });
    expect(workingIn(lane(bar, sword), sword)).toBe('artisan');
    expect(workingIn(lane(sword, null), bar)).toBe('artisan');
    expect(workingIn(lane(bar, null), sword)).toBeUndefined();
  });
});
