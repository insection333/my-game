// Session 315: the full audit's play-through held every goal's Start to what the engine then did, and some were
// refused: the first step "Forge a copper sword" with one copper bar of the three its sword takes (it asked only that
// one be held), a short goal made while a lane cooked silver eels, after the eels ran out, and a day's goal whose
// skill's best work was a standing stone without its key. Where the player lacks what a goal's work takes, the
// row says what ("Needs silver eel"), as First steps have said "Needs copper ore" since session 110; a day's goal
// starts the best work the player can do in its skill.
import { XP_TABLE } from '@idle-clash/content';
import { createEngine, newState, seeded, type State } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { goals } from '../src/goals/index.ts';
import type { GoalsView } from '../src/goals/index.ts';
import { actionRegistry, FEATURES } from '../src/index.ts';
import { skillActions } from '../src/shared/catalog.ts';

const T0 = Date.UTC(2026, 10, 30, 9);
const engine = createEngine(actionRegistry(FEATURES, () => true));
const view = (s: State) => goals.slots['hearth.goals']({ state: s, now: T0 }) as unknown as GoalsView;
const starts = (s: State, button: unknown) => {
  const command = (button as { command?: Parameters<typeof engine.command>[2] } | null)?.command;
  return !command || engine.command(s, T0, command, seeded(1)).result.ok;
};
const skills = (l: Record<string, number>) =>
  Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { xp: XP_TABLE[v] }]));

describe("a goal's Start, held to what its work takes", () => {
  it('says the sword lacks a bar where one of two is held', () => {
    const s: State = {
      ...newState(1, T0),
      skills: skills({ woodcutting: 3, mining: 3, smithing: 3 }),
      items: { 'copper-bar': 1 },
      features: { goals: { claimed: ['chop-a-pine', 'mine-copper-ore', 'smelt-a-copper-bar'] } },
    };
    const row = view(s).rows.find((r) => r.id === 'forge-a-copper-sword')!;
    expect(starts(s, row.button)).toBe(true);
    expect(row.button ? '' : row.note).toMatch(/^Needs copper bar/);
  });

  it('says what a short goal lacks once its ingredient has run out', () => {
    const s: State = {
      ...newState(1, T0),
      skills: skills({ cooking: 40, fishing: 40 }),
      features: {
        goals: {
          claimed: [
            'chop-a-pine',
            'mine-copper-ore',
            'smelt-a-copper-bar',
            'forge-a-copper-sword',
            'wear-your-sword',
            'defeat-a-hollow-rat',
          ],
          short: [
            {
              id: 'short-1',
              kind: 'count',
              skill: 'cooking',
              action: { feature: 'cooking', id: 'cooked-perch' },
              lane: 'artisan',
              target: 50,
              base: 0,
              reward: 100,
              at: T0,
              follows: true,
            },
          ],
        },
      },
    };
    const row = view(s).rows.find((r) => r.id === 'short-1')!;
    expect(row.button).toBeNull();
    expect(row.note).toMatch(/^Needs perch/);
  });

  it("starts the best work a day's goal can begin, past a stone whose key is not held", () => {
    const claimed = [
      'chop-a-pine',
      'mine-copper-ore',
      'smelt-a-copper-bar',
      'forge-a-copper-sword',
      'wear-your-sword',
      'defeat-a-hollow-rat',
    ];
    const s: State = {
      ...newState(1, T0),
      skills: skills({ runecraft: 99 }),
      features: {
        goals: {
          claimed,
          daily: {
            day: new Date(T0).toISOString().slice(0, 10),
            skill: 'runecraft',
            target: 5_000,
            base: XP_TABLE[99],
            reward: 900,
            claimed: false,
          },
        },
      },
    };
    const row = view(s).rows.find((r) => r.id === 'daily')!;
    expect(row.button).not.toBeNull();
    expect(starts(s, row.button)).toBe(true);
  });

  it('says the Storehouse has no room for what a goal makes, where Start would be refused', () => {
    // As many kinds held as the Storehouse has spaces, none of them perch: no space for the fish.
    const kinds = [
      ...new Set(skillActions().flatMap((k) => k.actions.flatMap((a) => (a.gives ?? []).map((g) => g.item)))),
    ].filter((i) => i !== 'perch');
    const items = Object.fromEntries(kinds.slice(0, 24).map((i) => [i, 5]));
    const s: State = {
      ...newState(1, T0),
      skills: skills({ fishing: 10 }),
      items,
      features: {
        goals: {
          claimed: [
            'chop-a-pine',
            'mine-copper-ore',
            'smelt-a-copper-bar',
            'forge-a-copper-sword',
            'wear-your-sword',
            'defeat-a-hollow-rat',
          ],
          short: [
            {
              id: 'short-1',
              kind: 'count',
              skill: 'fishing',
              action: { feature: 'fishing', id: 'perch-shallows' },
              lane: 'gathering',
              target: 50,
              base: 0,
              reward: 100,
              at: T0,
              follows: true,
            },
          ],
        },
      },
    };
    const row = view(s).rows.find((r) => r.id === 'short-1')!;
    expect(starts(s, row.button)).toBe(true);
    expect(row.button ? '' : row.note).toMatch(/^No room in the Storehouse/);
  });
});
