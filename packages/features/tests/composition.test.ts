// Session 330: the page and the server agree. The page plays the same engine a second at a time to show the
// lanes as they go, and the server plays it in one stride at the next request; the kernel is held to composing
// (advance to b then to c is advance to c) over sample actions, and here the game's own actions are: every
// real action started or queued on players three weeks, two months, a year and two years in, played in one
// stride and in pieces (a second at a time for a while, then strides of any length, past the day's rest), must
// leave the same save and say the same events. A rule that read the stride's end, or the clock rather than the
// moment its work ended, would show a page one thing and write the save another.
import {
  createEngine,
  HOUR,
  LANE_IDS,
  laneKind,
  newState,
  seeded,
  type GameEvent,
  type State,
} from '@idle-clash/kernel';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { actionRegistry, FEATURES } from '../src/index.ts';
import { elder, keeper } from '../../../tools/verify/web/elder.ts';
import { sage } from '../../../tools/verify/web/sage.ts';
import { veteran } from '../../../tools/verify/web/veteran.ts';
import { T0 } from './helpers/expedition.ts';

const engine = createEngine(actionRegistry(FEATURES, () => true));
const ctx = { engine } as Parameters<typeof sage>[0];
const base = () => newState(330, T0 - 24 * HOUR);
const PLAYERS: Record<string, State> = {
  veteran: veteran(ctx, base(), T0),
  elder: elder(ctx, base(), T0),
  keeper: keeper(ctx, base(), T0),
  sage: sage(ctx, base(), T0),
};
const ACTIONS = FEATURES.flatMap((f) =>
  Object.entries(f.rules).map(([id, rules]) => ({ action: { feature: f.id, id }, kind: rules.lane })),
);

const plan = fc.record({
  who: fc.constantFrom(...Object.keys(PLAYERS)),
  // Up to three presses a lane kind: the first starts, the rest queue.
  work: fc.array(fc.constantFrom(...ACTIONS), { minLength: 1, maxLength: 9 }),
  seconds: fc.integer({ min: 0, max: 40 }),
  strides: fc.array(fc.integer({ min: 1, max: 9 * HOUR }), { minLength: 1, maxLength: 6 }),
});

describe('the game played a second at a time and in one stride', () => {
  it('leaves the same save and says the same events', () => {
    fc.assert(
      fc.property(plan, ({ who, work, seconds, strides }) => {
        let s = PLAYERS[who];
        const rng = seeded(s.seed);
        for (const { action, kind } of work) {
          const lane = LANE_IDS.find((l) => laneKind(l) === kind)!;
          const type = s.lanes[lane].current ? 'queueNext' : 'start';
          s = engine.command(s, T0, { type, lane, action }, rng).state;
        }
        const steps = [...Array.from({ length: seconds }, () => 1_000), ...strides];
        const end = T0 + steps.reduce((a, b) => a + b, 0);
        const whole = engine.advance(s, end, rng);
        let pieces = s;
        const said: GameEvent[] = [];
        let t = T0;
        for (const ms of steps) {
          const out = engine.advance(pieces, (t += ms), rng);
          pieces = out.state;
          said.push(...out.events);
        }
        expect(pieces).toEqual(whole.state);
        expect(said).toEqual(whole.events);
      }),
      { numRuns: Number(process.env.RUNS ?? 40) },
    );
  }, 240_000);
});
