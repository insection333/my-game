// Session 325: a level that brings a rank of practised hands makes every completion count for more, so the
// completion that brings it can lift the action's mastery a step; the step was judged before and after with
// the new rank alone, so a step reached so was never said, though the row showed it.
import { masteryStep, XP_TABLE } from '@idle-clash/content';
import { createEngine, newState, seeded, type State } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { actionRegistry, FEATURES } from '../src/index.ts';
import { perksAt } from '../src/shared/skill.ts';
import { LADDER } from '../src/woodcutting/content.ts';

const T0 = Date.UTC(2026, 10, 20, 9);
const engine = createEngine(actionRegistry(FEATURES, () => true));

describe('a mastery step brought by a level', () => {
  it('is said', () => {
    // The first level past 1 that brings more mastery gain, and a pine tree done short of a step at the old
    // gain that the new gain has already carried it over.
    const level = XP_TABLE.findIndex(
      (_, l) => l > 1 && perksAt(LADDER, l).masteryGain > perksAt(LADDER, l - 1).masteryGain,
    );
    const [g0, g1] = [perksAt(LADDER, level - 1).masteryGain, perksAt(LADDER, level).masteryGain];
    let done = 1;
    while (!(masteryStep(done + 1, g0) === masteryStep(done, g0) && masteryStep(done, g1) > masteryStep(done, g0)))
      done++;
    const s0 = newState(1, T0);
    const s: State = {
      ...s0,
      skills: { woodcutting: { xp: XP_TABLE[level] - 1 } },
      mastery: { 'woodcutting:pine-tree': done },
    };
    const started = engine.command(
      s,
      T0,
      { type: 'start', lane: 'gathering', action: { feature: 'woodcutting', id: 'pine-tree' } },
      seeded(1),
    );
    const out = engine.input(started.state, T0 + 60_000, seeded(1));
    const first = out.events.findIndex((e) => e.type === 'levelUp');
    expect(first).toBeGreaterThanOrEqual(0);
    expect(out.events.some((e) => e.type === 'masteryStep' && e.step === masteryStep(done + 1, g1))).toBe(true);
  });
});
