// Session 324: a Rare find used on an action adds 500 completions to its mastery, which session 181 kept
// apart from the work itself for bounties and the week's task. The deeds, the career, a region overcome, a
// short goal, the first steps and the forged milestone still counted them as done: three torn banners on the
// orc raider slew 1,500 of them for the slayer deeds, and a carved acorn finished "Chop 50 pine trees".
import { XP_TABLE } from '@idle-clash/content';
import { newState, type State } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { Reader } from '../src/deeds/reader.ts';
import { shortProgress } from '../src/goals/ladder.ts';
import { useFind } from '../src/storehouse/finds.ts';
import { allSkills } from '../src/shared/standing.ts';
import '../src/index.ts';

const T0 = Date.UTC(2026, 10, 2, 12);

function veteran(): State {
  const s = newState(4, T0);
  s.skills = Object.fromEntries(allSkills().map((k) => [k, { xp: XP_TABLE[60] }]));
  s.items = { 'torn-banner': 3, 'carved-acorn': 1 };
  return s;
}

describe('a Rare find’s completions', () => {
  it('give mastery, not foes slain or work done', () => {
    let s = veteran();
    const goal = {
      id: 'g',
      kind: 'count',
      action: { feature: 'woodcutting', id: 'pine-tree' },
      target: 50,
      base: 0,
    } as const;
    s = useFind(s, 'torn-banner', { feature: 'combat', id: 'orc-raider' }, T0, 3).state;
    s = useFind(s, 'carved-acorn', { feature: 'woodcutting', id: 'pine-tree' }, T0, 1).state;
    expect(s.mastery['combat:orc-raider']).toBe(1_500);
    const r = new Reader(s, T0);
    expect(r.defeats('orc-raider')).toBe(0);
    expect(r.allDefeats()).toBe(0);
    expect(r.work('woodcutting')).toBe(0);
    expect(r.mastery('combat')).toBeGreaterThan(0);
    expect(shortProgress(s, goal as never).now).toBe(0);
  });
});
