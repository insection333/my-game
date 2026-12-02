// Session 316: a lane told "smelt, then forge" (the lanes' Make press since session 309, or Next) smelted the ore
// it had, forged the bars, and then stood "Out of copper bar" for good while the Gathering lane mined the ore to
// smelt more: a lane woke only for what it last ran (session 149), and nothing ever smelted again. The review of
// 30 November found a hands-off forge stopped most mornings so. A lane whose Next took over when what it ran
// went dry keeps what ran as the work that feeds it: out of bars with ore come in, it smelts, then forges.
import { describe, expect, it } from 'vitest';
import { createEngine, HOUR, newState, seeded, SECOND, type Command, type State } from '../src/index.ts';
import { A, registry, T0 } from './fixtures.ts';

const engine = createEngine(registry);
const rng = seeded(316);
const run = (s: State, at: number, cmd: Command) => {
  const out = engine.command(s, at, cmd, rng);
  expect(out.result).toEqual({ ok: true });
  return out.state;
};

/** Mining copper, smelting the three ore held, then Next: copper swords. */
function chained(): State {
  let s = run(newState(316, T0), T0, { type: 'start', lane: 'gathering', action: A.copper });
  s.items['copper-ore'] = 3;
  s = run(s, T0, { type: 'start', lane: 'artisan', action: A.bar });
  return run(s, T0, { type: 'queueNext', lane: 'artisan', action: A.sword });
}

describe('a lane told to smelt, then forge', () => {
  it('goes on smelting and forging from the ore the mine brings, for as long as it brings it', () => {
    const { state, events } = engine.advance(chained(), T0 + 8 * HOUR, rng);
    // A sword takes three bars of 5 s and 22.5 s at the anvil: 37.5 s a sword, about 768 in eight hours, while the
    // mine (3,840 ore) keeps ahead of it. Before, the forge stood "Out of copper bar" after the first.
    expect(state.items['copper-sword'] ?? 0).toBeGreaterThan(700);
    // The forge said it ran dry once at most; its waits after that are quiet.
    expect(events.filter((e) => e.type === 'laneStopped' && e.lane === 'artisan').length).toBeLessThanOrEqual(2);
  });

  it('forgets what fed it once the player sets its work', () => {
    let s = engine.advance(chained(), T0 + 2 * 60 * SECOND, rng).state;
    s = run(s, T0 + 2 * 60 * SECOND, { type: 'stop', lane: 'artisan' });
    s.items['copper-bar'] = 3;
    s = run(s, T0 + 2 * 60 * SECOND, { type: 'start', lane: 'artisan', action: A.sword });
    const swords = s.items['copper-sword'] ?? 0;
    const { state } = engine.advance(s, T0 + 2 * HOUR, rng);
    // Forging alone, it forges the bars it has and waits for bars; the ore piles up unsmelted.
    expect(state.items['copper-sword']).toBe(swords + 1);
    expect(state.items['copper-ore']).toBeGreaterThan(900);
    expect(state.lanes.artisan.feeder).toBeUndefined();
  });

  // Session 317: with the game's own numbers the mine outpaces the smelter, so a lane told "smelt, then forge"
  // smelted for ever (20,000 bars in a day) and never forged: its Next takes over only when the smelting runs
  // dry. Make says the bars feed the sword, and a lane feeding its Next hands over as soon as the Next can start.
  it('forges as soon as it has the bars, when the bars feed the sword, however much ore there is', () => {
    let s = run({ ...newState(317, T0), items: { 'copper-ore': 2_000 } }, T0, {
      type: 'start',
      lane: 'artisan',
      action: A.bar,
    });
    s = run(s, T0, { type: 'queueNext', lane: 'artisan', action: A.sword, feeds: true });
    const { state, events } = engine.advance(s, T0 + 2 * HOUR, rng);
    // 37.5 s a sword at the lane's own pace: about 192 in two hours, the bars made as they are needed.
    expect(state.items['copper-sword'] ?? 0).toBeGreaterThan(180);
    expect(state.items['copper-bar'] ?? 0).toBeLessThan(3);
    expect(events.filter((e) => e.type === 'laneStopped')).toEqual([]);
  });

  it('smelts first and forges after as before, when the sword is only queued', () => {
    let s = run({ ...newState(317, T0), items: { 'copper-ore': 2_000 } }, T0, {
      type: 'start',
      lane: 'artisan',
      action: A.bar,
    });
    s = run(s, T0, { type: 'queueNext', lane: 'artisan', action: A.sword });
    const { state } = engine.advance(s, T0 + 2 * HOUR, rng);
    expect(state.items['copper-sword'] ?? 0).toBe(0);
  });

  // Session 318: a staff takes bars and logs; out of logs, the lane turned back to smelting (it had not stopped,
  // so nothing was said) and smelted every bar the ore allowed while the staff never came. It stops, said, and
  // waits for logs; it turns back to its feeder only for what the feeder makes.
  it('stops, said, when the Next runs out of what its feeder does not make', () => {
    let s = run({ ...newState(318, T0), items: { 'copper-ore': 500, 'pine-logs': 2 } }, T0, {
      type: 'start',
      lane: 'artisan',
      action: A.bar,
    });
    s = run(s, T0, { type: 'queueNext', lane: 'artisan', action: A.staff, feeds: true });
    const { state, events } = engine.advance(s, T0 + HOUR, rng);
    expect(state.items['copper-staff']).toBe(2);
    expect(state.items['copper-ore']).toBeGreaterThan(490);
    expect(state.lanes.artisan.stopped?.reason).toEqual({ code: 'outOfInputs', detail: { item: 'pine-logs' } });
    expect(events.filter((e) => e.type === 'laneStopped')).toHaveLength(1);
  });

  // Session 319: stopping on a feeder's Next for something the feeder does not make (session 318) left whatever
  // was queued after it stranded, a lane stopped with work to come that nothing would start.
  it('goes on to what is queued after a Next stopped for want of something the feeder does not make', () => {
    let s = run({ ...newState(319, T0), items: { 'copper-ore': 500, 'pine-logs': 1 } }, T0, {
      type: 'start',
      lane: 'artisan',
      action: A.bar,
    });
    s = run(s, T0, { type: 'queueNext', lane: 'artisan', action: A.staff, feeds: true });
    s = run(s, T0, { type: 'queueNext', lane: 'artisan', action: A.sword });
    const { state } = engine.advance(s, T0 + HOUR, rng);
    expect(state.items['copper-staff']).toBe(1);
    expect(state.items['copper-sword'] ?? 0).toBeGreaterThan(0);
    expect(state.lanes.artisan.current === null && state.lanes.artisan.next !== null).toBe(false);
  });
});
