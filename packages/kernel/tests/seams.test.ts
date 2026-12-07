// Session 330: two seams between the engine's own rules, found reading it whole.
import { describe, expect, it } from 'vitest';
import { createEngine, HOUR, MINUTE, newState, seeded, type Command, type State } from '../src/index.ts';
import { A, registry, T0 } from './fixtures.ts';

const engine = createEngine(registry);
const rng = seeded(330);
const run = (s: State, at: number, cmd: Command) => {
  const out = engine.command(s, at, cmd, rng);
  expect(out.result).toEqual({ ok: true });
  return out.state;
};

describe("the fire's lane, its work ending as the fire goes out", () => {
  // The fire burns five minutes past the last press, and an action whose time divides that (7.5 s here; the
  // game's 3, 4, 5 and 6 s actions too) started by that press ends at the very moment the fire goes out. The
  // completion was then taken as any other, its restart refused for the fire, and the lane's queue, which a fire
  // gone out mid-action lets go, was tried one by one: each said as a stop, and the lane left stopped on the
  // last of them, so the fire lit again started that in place of the work the lane ran.
  it('stops on what it ran, once, and takes that up again when the fire is lit', () => {
    let s = run(newState(330, T0), T0, { type: 'start', lane: 'gathering', action: A.pine });
    s = run(s, T0, { type: 'start', lane: 'gathering2', action: A.copper });
    s.lanes.gathering2.next = A.pine; // a Next the fire's lane cannot start while the other lane cuts pine
    const out = engine.advance(s, T0 + 10 * MINUTE, rng);
    const stops = out.events.filter((e) => e.type === 'laneStopped' && e.lane === 'gathering2');
    expect(stops).toHaveLength(1);
    expect(out.state.lanes.gathering2.stopped).toMatchObject({ reason: { code: 'fireOut' }, action: A.copper });
    expect(out.state.items['copper-ore']).toBe(40);
    const back = engine.input(out.state, T0 + HOUR, rng);
    expect(back.state.lanes.gathering2.current?.action).toEqual(A.copper);
  });
});

describe('a Start that is refused', () => {
  // Start let go of the lane's chain before it knew whether the action could start, so a Start refused (a staff
  // with no logs held, which its row offers and answers "Out of pine logs") left the lane smelting with its Next
  // still queued but no longer fed: it smelted every bar the ore allowed and never forged (session 317's fault).
  it('leaves the chain the lane was on as it was', () => {
    let s = run({ ...newState(330, T0), items: { 'copper-ore': 2_000 } }, T0, {
      type: 'start',
      lane: 'artisan',
      action: A.bar,
    });
    s = run(s, T0, { type: 'queueNext', lane: 'artisan', action: A.sword, feeds: true });
    const refused = engine.command(s, T0, { type: 'start', lane: 'artisan', action: A.staff }, rng);
    expect(refused.result).toMatchObject({ ok: false, reason: { code: 'outOfInputs' } });
    const { state } = engine.advance(refused.state, T0 + 2 * HOUR, rng);
    expect(state.items['copper-sword'] ?? 0).toBeGreaterThan(180);
    expect(state.items['copper-bar'] ?? 0).toBeLessThan(3);
  });

  it('still lets the chain go when the Start is taken', () => {
    let s = run({ ...newState(330, T0), items: { 'copper-ore': 2_000, 'pine-logs': 5 } }, T0, {
      type: 'start',
      lane: 'artisan',
      action: A.bar,
    });
    s = run(s, T0, { type: 'queueNext', lane: 'artisan', action: A.sword, feeds: true });
    s.items['copper-bar'] = 1;
    s = run(s, T0, { type: 'start', lane: 'artisan', action: A.staff });
    expect(s.lanes.artisan.feeder).toBeUndefined();
  });
});
