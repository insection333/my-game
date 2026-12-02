// Session 320: a bad actor's play-through found that the twists a route drew were counted as met the moment it
// was laid down, and a route laid down but not begun can be laid down again (or given up) for nothing, so a
// player who set out and gave up a few dozen times had met every twist, and the deed Weathered ("Meet all 10
// twists on your expeditions") was done without one fight. A twist is met once its run fights its first stage.
import { seeded } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { TWISTS } from '../src/shared/expeditions/data.ts';
import { expeditionsOf } from '../src/shared/expeditions/state.ts';
import { nextRoute } from '../src/expeditions/route.ts';
import { abandon, setOut } from '../src/expeditions/routes.ts';
import { engine, fighterAt, T0 } from './helpers/expedition.ts';

describe('twists met', () => {
  it('are not met by setting out and giving up', () => {
    let s = fighterAt('march', 7);
    for (let k = 0; k < 200; k++) {
      const route = nextRoute(s, 'march', 1)!;
      s = abandon(setOut(s, 'march', 1, route.roads[0]).state).state;
    }
    for (let k = 0; k < 50; k++) s = setOut(s, 'march', 1, nextRoute(s, 'march', 1)!.roads[0]).state;
    expect(expeditionsOf(s).twists).toEqual([]);
    expect(TWISTS.length).toBeGreaterThan(1);
  });

  it('are met once the run fights its first stage', () => {
    let s = fighterAt('march', 7);
    const route = nextRoute(s, 'march', 1)!;
    s = setOut(s, 'march', 1, route.roads[0]).state;
    s = engine.command(
      s,
      T0,
      { type: 'start', lane: 'combat', action: { feature: 'expeditions', id: 'march' } },
      seeded(7),
    ).state;
    s = engine.advance({ ...s, lastSeen: T0 + 15 * 60_000 }, T0 + 15 * 60_000, seeded(7)).state;
    expect(expeditionsOf(s).run?.at ?? 0).toBeGreaterThan(0);
    expect([...expeditionsOf(s).twists].sort()).toEqual([...route.twists].sort());
  });
});
