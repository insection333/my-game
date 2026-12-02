// Session 324: a skill's practised-hands perk makes each completion count for more (Cooking's +116% at 99), and
// the row, the effects and the step's moment read mastery so; the deeds, the milestone, the short goals and the
// row's own bar read the completions bare, so the row said Mastery 10 while the deed for it and the milestone
// waited for more than twice the work, and the bar drew backwards.
import { XP_TABLE } from '@idle-clash/content';
import { newState, type State } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { cooking } from '../src/cooking/index.ts';
import { woodcutting } from '../src/woodcutting/index.ts';
import { Reader } from '../src/deeds/reader.ts';
import { milestoneProgress, shortProgress } from '../src/goals/ladder.ts';
import { MILESTONES } from '../src/goals/content.ts';
import { masteryOf } from '../src/shared/skill.ts';
import '../src/index.ts';

const T0 = Date.UTC(2026, 10, 2, 12);
type Row = { action: { id: string }; masteryStep: number; masteryProgress: number };

function at(skill: string, key: string, done: number): State {
  const s = newState(1, T0);
  s.skills[skill] = { xp: XP_TABLE[99] };
  s.mastery[key] = done;
  return s;
}
const row = (f: typeof cooking, s: State, id: string) =>
  (f.slots['skill.actions']({ state: s, now: T0 }) as unknown as Row[]).find((r) => r.action.id === id)!;

describe('mastery with a skill’s gain', () => {
  it('reads the same step on the row, in the deeds, the milestone and a goal', () => {
    // 14,000 bare is step 9; at Cooking 99 it counts as more than 28,800, step 10.
    const s = at('cooking', 'cooking:cooked-perch', 14_000);
    expect(row(cooking, s, 'cooked-perch').masteryStep).toBe(10);
    expect(masteryOf(s, 'cooking:cooked-perch')).toBe(10);
    const r = new Reader(s, T0);
    expect(r.mastered(10)).toBe(1);
    expect(r.mastery('cooking')).toBe(10);
    const m = MILESTONES.find((x) => x.kind === 'mastery')!;
    expect(milestoneProgress(s, m).now).toBe(10);
    const goal = { id: 'g', kind: 'mastery', action: { feature: 'cooking', id: 'cooked-perch' }, target: 10, base: 0 };
    expect(shortProgress(s, goal as never).now).toBe(10);
  });

  it('draws the bar forward from the step reached', () => {
    // 60 bare counts as about 109 at Woodcutting 99: step 2, a sixth of the way to 3.
    const r = row(woodcutting, at('woodcutting', 'woodcutting:pine-tree', 60), 'pine-tree');
    expect(r.masteryStep).toBe(2);
    expect(r.masteryProgress).toBeGreaterThan(0.1);
    expect(r.masteryProgress).toBeLessThan(0.2);
  });
});
