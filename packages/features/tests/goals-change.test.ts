// Goals that ask for a choice (session 306, the fun plan of 30 November). Every goal followed what the lanes
// were already doing, so each finished while the player was away and claiming read as a payslip ("Claim all
// 15" for a player back after two hours). One short goal at a time now asks for a trained skill no lane works
// at, for half again the cache, and once a day the day's goal may be swapped for one, for half again too. Both
// are offered, never asked: a hands-off player's lanes still finish the rest.
import { XP_TABLE } from '@idle-clash/content';
import { createEngine, newState, seeded, type State } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { goals } from '../src/goals/index.ts';
import { goalsOf } from '../src/goals/state.ts';
import type { GoalsView } from '../src/goals/index.ts';
import { actionRegistry, FEATURES } from '../src/index.ts';

const T0 = Date.UTC(2026, 9, 28, 9);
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

const view = (s: State, now = T0) => goals.slots['hearth.goals']({ state: s, now }) as unknown as GoalsView;

describe('a goal that asks for a choice', () => {
  it('keeps one short goal for a trained skill no lane works at, beside the lanes\u2019 own, for half again', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const short = goalsOf(refresh(atWork(seed))).short;
      expect(
        short.map((g) => g.action.id),
        `seed ${seed}`,
      ).toEqual(expect.arrayContaining(['oak-tree', 'iron-bar']));
      const change = short.filter((g) => g.change);
      expect(change, `seed ${seed}`).toHaveLength(1);
      expect(['woodcutting', 'smithing']).not.toContain(change[0].skill);
      const usual = short.find((g) => !g.change)!.reward;
      expect(change[0].reward / usual).toBeGreaterThan(1.3);
    }
  });

  it('offers to swap the day\u2019s goal once, for a skill no lane works at, for half again the cache', () => {
    const s = refresh(atWork(2));
    const daily = goalsOf(s).daily!;
    const row = view(s).rows.find((r) => r.id === 'daily')!;
    expect(row.alt?.text).toMatch(/^Or: Earn [\d,]+ \w+ XP today, for a cache of about [\d,]+ gold$/);
    const swapped = goals.routes.swapDaily.run(s, {}, T0);
    expect(swapped.result).toEqual({ ok: true });
    const next = goalsOf(swapped.state).daily!;
    expect(['woodcutting', 'smithing', daily.skill]).not.toContain(next.skill);
    expect(next.reward / daily.reward).toBeGreaterThan(1.3);
    expect(view(swapped.state).rows.find((r) => r.id === 'daily')!.alt).toBeUndefined();
    expect(goals.routes.swapDaily.run(swapped.state, {}, T0).result).toEqual({ ok: false });
  });
});

// Session 311: the change of pace and the day's swap took a skill's best work whether or not it could be done, so
// a player with no bars was asked to fletch iron arrows, or one with no key to work a standing stone, and the press
// of Start was refused.
describe('a change of pace the player can take up', () => {
  const startable = (s: State, button: unknown) => {
    const command = (button as { command?: Parameters<typeof engine.command>[2] } | null)?.command;
    return !!command && engine.command(s, T0, command, seeded(1)).result.ok;
  };

  it('asks for work whose ingredients are held for the whole goal', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const s = refresh(atWork(seed));
      const change = goalsOf(s).short.find((g) => g.change);
      if (!change) continue;
      const row = view(s).rows.find((r) => r.id === change.id)!;
      expect(startable(s, row.button), `seed ${seed}: ${change.action.id}`).toBe(true);
    }
  });

  it('swaps the day’s goal only for work its Start can begin', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const swapped = goals.routes.swapDaily.run(refresh(atWork(seed)), {}, T0).state;
      const row = view(swapped).rows.find((r) => r.id === 'daily')!;
      if (row.state === 'working') continue;
      expect(startable(swapped, row.button), `seed ${seed}: ${goalsOf(swapped).daily!.skill}`).toBe(true);
    }
  });
});
