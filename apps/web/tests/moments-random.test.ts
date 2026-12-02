// Session 325: the lanes and the moments drawn over random play. Session 109 drew every action's lane and its
// mastery and stop moments by hand-written events; here the engine makes the events, from starts, queues and
// stops of any action in any order with hours passing, and every lane, moment and notice line they bring is
// drawn and read for a word left unfilled, NaN or a stray minus.
import { XP_TABLE } from '@idle-clash/content';
import { actionRegistry, allSkills, FEATURES, recap } from '@idle-clash/features';
import {
  createEngine,
  laneKind,
  LANE_IDS,
  newState,
  seeded,
  type ActionRef,
  type Command,
  type GameEvent,
  type LaneId,
  type State,
} from '@idle-clash/kernel';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { laneViews } from '../src/shell/Lanes.tsx';
import { momentsFrom } from '../src/shell/moments.ts';

const T0 = Date.UTC(2026, 10, 18, 9);
const H = 3_600_000;
const engine = createEngine(actionRegistry(FEATURES, () => true));
const every = FEATURES.flatMap((f) =>
  Object.entries(f.rules).map(([id, rules]) => ({
    action: { feature: f.id, id },
    lane: LANE_IDS.find((l) => laneKind(l) === rules.lane)!,
  })),
);
const items = FEATURES.flatMap((f) => (f.content.items ?? []).map((i) => i.id));

/** A player some way in, by the seed: every skill at 10, 60 or 99, and none, a few or plenty of every item. */
function grown(seed: number): State {
  const s = newState(seed, T0);
  const level = [10, 60, 99][seed % 3];
  const held = [0, 3, 40][Math.floor(seed / 3) % 3];
  return {
    ...s,
    skills: Object.fromEntries(allSkills().map((k) => [k, { xp: XP_TABLE[level] }])),
    items: { ...Object.fromEntries(held ? items.map((i) => [i, held]) : []), gold: 2_000_000 },
  };
}

const pick = fc.integer({ min: 0, max: every.length - 1 });
const step = fc.oneof(
  pick.map((i): Command => ({ type: 'start', lane: every[i].lane, action: every[i].action })),
  pick.map((i): Command => ({ type: 'queueNext', lane: every[i].lane, action: every[i].action })),
  fc.constantFrom(...LANE_IDS).map((lane): Command => ({ type: 'stop', lane })),
  fc.constant<Command>({ type: 'stoke' }),
  fc.integer({ min: 1, max: 9 * H }).map((ms) => ms),
);

const BAD = /NaN|undefined|Infinity|\{[a-zA-Z]+\}|[" (]-\d|\b(?:of|to|on|at|by|from|against|with|for|and|the) The\b/;

function play(seed: number, plan: (Command | number)[]) {
  let state = grown(seed);
  let t = T0;
  const rng = seeded(seed);
  const events: GameEvent[] = [];
  for (const s of plan) {
    t += typeof s === 'number' ? s : 1_000;
    const out = typeof s === 'number' ? engine.input(state, t, rng) : engine.command(state, t, s, rng);
    state = out.state;
    events.push(...out.events);
    const now = state;
    const at = t;
    const canStart = (lane: LaneId, action: ActionRef) =>
      engine.command(now, at, { type: 'start', lane, action }, seeded(now.seed)).result.ok;
    for (const v of laneViews(state, t, FEATURES, canStart)) {
      const words = [v.doing, v.chip, v.short, v.note, v.fix?.label, v.again?.label, v.make?.label, v.gather?.label];
      for (const w of [...words, v.better?.label, v.better?.note]) if (w) expect(w, v.id).not.toMatch(BAD);
      // Every offer a lane makes is one the engine takes (session 268 held them on a live server).
      for (const offer of [v.again, v.make, v.better])
        if (offer) expect(canStart(v.id, offer.action), offer.label).toBe(true);
      if (v.gather) expect(canStart('gathering', v.gather.action), v.gather.label).toBe(true);
    }
  }
  for (const m of momentsFrom(events, T0 - 1, FEATURES)) expect(`${m.title} ${m.body ?? ''}`).not.toMatch(BAD);
  for (const e of events) {
    const line = recap.noticeLine(e);
    if (line) expect(line.text, e.type).not.toMatch(BAD);
  }
}

describe('the lanes and moments over random play', () => {
  it('draw every lane, moment and notice in words', () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 1e6 }), fc.array(step, { minLength: 1, maxLength: 25 }), play), {
      numRuns: Number(process.env.RUNS ?? 40),
    });
  }, 60_000);
});
