// No sequence of a player's own requests can spoil their save or make something from nothing: every
// feature route and every command, with any input its schema accepts, in any order and with time
// passing between, leaves a save that reads back without a repair, and a refusal changes nothing; and every
// view drawn from what it leaves draws without a fault, an unfilled word or a bar outside its track (session 324).
import { GEAR_SLOTS, XP_TABLE } from '@idle-clash/content';
import {
  HOUR,
  load,
  mend,
  newState,
  SAVE_VERSION,
  seeded,
  type Command,
  type GameEvent,
  type State,
} from '@idle-clash/kernel';
import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FEATURES } from '../src/index.ts';
import { FOES } from '../src/shared/combat/data.ts';
import { relics } from '../src/shared/expeditions/relics.ts';
import { DEEP_RELICS } from '../src/shared/expeditions/deep-relics.ts';
import { BOSSES } from '../src/shared/expeditions/data.ts';
import { SEASON_EPOCH } from '../src/shared/season.ts';
import { weekOf } from '../src/shared/week-time.ts';
import { expeditionsOf, setExpeditions } from '../src/shared/expeditions/state.ts';
import { allSkills } from '../src/shared/standing.ts';
import { noticeLine } from '../src/shared/recap-words.ts';
import { composes } from './helpers/composes.ts';
import { engine, T0 } from './helpers/expedition.ts';
import { sage } from '../../../tools/verify/web/sage.ts';

const ITEMS = FEATURES.flatMap((f) => (f.content.items ?? []).map((i) => i.id));
const ACTIONS = FEATURES.flatMap((f) => (f.content.actions ?? []).map((a) => ({ feature: f.id, id: a.id })));
const SKILLS = allSkills();
const LANES = ['gathering', 'gathering2', 'artisan', 'combat'] as const;
const ROUTES = FEATURES.flatMap((f) => Object.entries(f.routes).map(([name, route]) => ({ f, name, route })));

/** Values for each field a route takes, by its name: real ids and some that are not. */
const POOL: Record<string, fc.Arbitrary<unknown>> = {
  item: fc.constantFrom(...ITEMS, 'gold', 'no-such-item'),
  count: fc.constantFrom(1, 2, 7, 50, 1_000, 1_000_000_000),
  slot: fc.constantFrom(...GEAR_SLOTS),
  goal: fc.constantFrom('chop-a-pine', 'daily', 'no-such-goal'),
  region: fc.constantFrom('march', 'fen', 'peaks'),
  hours: fc.constantFrom(1, 2, 4, 8),
  road: fc.constantFrom('high-pass', 'low-road', 'no-such-road'),
  relic: fc.constantFrom(...relics().map((r) => r.id), ...DEEP_RELICS, 'no-such-relic'),
  skill: fc.constantFrom(...SKILLS, 'no-such-skill'),
  path: fc.constantFrom('bounty', 'lore', 'fortune', null),
  // An honour's kind, or a pedlar's lot (session 217).
  kind: fc.constantFrom(
    'title',
    'banner',
    'frame',
    'picture',
    'companion',
    'glow',
    'badge',
    'scene',
    'find',
    'material',
    'dish',
  ),
  // Sessions 191 and 218: the quartermaster's lots, gold given to the realm's work.
  lots: fc.constantFrom(1, 3, 1_000, 1_000_000),
  gold: fc.constantFrom(0, 1, 999, 1_000, 2_500_000, 1e12),
  // An honour, a deed to follow (session 242) or a gift by its number (session 254; the save is told of 1 and 2).
  id: fc.constantFrom('woad', 'the-kindled', 'squirrel', 'no-such-honour', null, 'level-woodcutting-40', 1, 2, 3),
  // Session 260: whether a run sets out again, a deed is followed, an item locked; a style to fight as.
  on: fc.boolean(),
  style: fc.constantFrom('melee', 'archery', 'magic'),
  // Sessions 172 to 179: a bounty's foe, the week's task to swap.
  foe: fc.constantFrom(...FOES.map((f) => f.id), 'no-such-foe'),
  task: fc.constantFrom(0, 1, 3, 4, -1),
  action: fc.constantFrom(...ACTIONS),
  // Session 307: a boss's challenge, set to a level (session 311).
  boss: fc.constantFrom(...BOSSES.map((b) => b.id), 'no-such-boss', '__proto__'),
  level: fc.constantFrom(0, 1, 2, 5, 10),
};

type Step =
  | { kind: 'route'; at: number; route: number; input: Record<string, unknown> }
  | { kind: 'command'; at: number; command: Command }
  | { kind: 'wait'; at: number };

const routeStep = fc.integer({ min: 0, max: ROUTES.length - 1 }).chain((route) => {
  const example = ROUTES[route].route.example as Record<string, unknown>;
  const fields = Object.fromEntries(Object.keys(example).map((k) => [k, POOL[k] ?? fc.constant(example[k])]));
  return fc.record({
    kind: fc.constant('route' as const),
    at: fc.integer({ min: 0, max: 30 * 60_000 }),
    route: fc.constant(route),
    input: fc.record(fields),
  });
});
const commandStep = fc.record({
  kind: fc.constant('command' as const),
  at: fc.integer({ min: 0, max: 10 * 60_000 }),
  command: fc.oneof(
    fc.record({
      type: fc.constant('start' as const),
      lane: fc.constantFrom(...LANES),
      action: fc.constantFrom(...ACTIONS),
    }),
    fc.record({
      type: fc.constant('queueNext' as const),
      lane: fc.constantFrom(...LANES),
      action: fc.constantFrom(...ACTIONS),
    }),
    fc.record({ type: fc.constantFrom('stop' as const, 'clearNext' as const), lane: fc.constantFrom(...LANES) }),
    // One of the three to come, by its place (session 240).
    fc.record({
      type: fc.constant('clearNext' as const),
      lane: fc.constantFrom(...LANES),
      at: fc.integer({ min: 0, max: 2 }),
    }),
    fc.constant({ type: 'stoke' as const }),
  ),
});
const waitStep = fc.record({ kind: fc.constant('wait' as const), at: fc.integer({ min: 0, max: 9 * HOUR }) });
const steps = fc.array(fc.oneof(routeStep, routeStep, commandStep, waitStep), { minLength: 1, maxLength: 30 });

/** A player well along: every skill at 99, plenty of everything, gold and marks to spend. */
function veteran(seed: number): State {
  const state: State = {
    ...newState(seed, T0),
    skills: Object.fromEntries(SKILLS.map((s) => [s, { xp: XP_TABLE[99] }])),
    items: { ...Object.fromEntries(ITEMS.map((i) => [i, 500])), gold: 50_000_000 },
  };
  // Two bosses beaten, one at a challenge (session 307), so a challenge can be set.
  setExpeditions(state, {
    ...expeditionsOf(state),
    marks: 2_000,
    wins: { 'barrow-king': 3, 'troll-chief': 40 },
    challenged: { 'troll-chief': 2 },
  });
  // The realm's week as the server tells it (session 174): fallen with this player's strike, a share owed.
  state.features.realm = {
    week: weekOf(T0),
    needed: 8,
    strikes: 9,
    mine: 2,
    fell: true,
    owed: { week: weekOf(T0), boss: 'troll-chief' },
  };
  // Two friends' gifts waiting (session 254).
  state.features.gifts = {
    waiting: [
      { id: 1, from: 'Alder', at: T0 - HOUR },
      { id: 2, from: 'Birch', at: T0 - HOUR },
    ],
  };
  return state;
}

function sound(state: State, now: number) {
  const doc = { version: SAVE_VERSION, state, requests: [] };
  expect(mend(JSON.parse(JSON.stringify(doc)), now).repairs).toEqual([]);
  for (const [id, n] of Object.entries(state.items)) {
    if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${id} held ${n}`);
  }
}

/** Selling and buying trade exactly what they say: nothing is made from nothing. */
function exchanged(route: string, input: Record<string, unknown>, before: State, after: State) {
  const held = (s: State, item: unknown) => s.items[item as string] ?? 0;
  const gold = held(after, 'gold') - held(before, 'gold');
  if (route === 'sell') {
    expect(held(before, input.item) - held(after, input.item)).toBe(input.count);
    expect(gold).toBeGreaterThan(0);
  }
  if (route === 'give' && input.item === undefined) expect(gold).toBe(-(input.gold as number));
  if (route === 'buy') {
    expect(held(after, input.item) - held(before, input.item)).toBe(input.count);
    expect(gold).toBeLessThan(0);
  }
}

function play(start: State, plan: Step[], from = T0) {
  let state = start;
  let t = from;
  const rng = seeded(start.seed);
  const events: GameEvent[] = [];
  const run = (r: { state: State; events?: readonly GameEvent[] }) => (events.push(...(r.events ?? [])), r.state);
  for (const step of plan) {
    t += step.at;
    if (step.kind === 'wait') state = run(engine.input(state, t, rng));
    else if (step.kind === 'command') state = run(engine.command(state, t, step.command, rng));
    else {
      const { route } = ROUTES[step.route];
      const input = route.input.safeParse(step.input);
      if (!input.success) continue;
      // As the server does: the world is brought up to now, then the route runs.
      state = run(engine.input(state, t, rng));
      const before = JSON.stringify(state);
      const out = route.run(state, input.data, t);
      if (!(out.result as { ok: boolean }).ok) expect(JSON.stringify(out.state)).toBe(before);
      else exchanged(ROUTES[step.route].name, input.data as Record<string, unknown>, state, out.state);
      state = run(out);
    }
    sound(state, t);
  }
  drawn(state, t);
  // The page, a second at a time, and the server, in one stride, play on from here alike (session 330).
  composes(engine, state, Math.max(t, state.clock));
  // Every event said as the tray and the recap say it (session 325).
  for (const e of events) said(`event ${e.type}`, noticeLine(e));
}

/** A bar's fill, a fraction, stands between nothing and whole; no count is below nothing. */
function walk(id: string, v: unknown, key = ''): void {
  if (typeof v === 'number') {
    if (/progress|fill|fraction|share/i.test(key) && !(v >= 0 && v <= 1)) throw new Error(`${id}: ${key} ${v}`);
    if (/^(count|have|held|now|of|done|left)$/i.test(key) && v < 0) throw new Error(`${id}: ${key} ${v}`);
  } else if (Array.isArray(v)) v.forEach((x) => walk(id, x, key));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(id, x, k);
}

const SLOTS = FEATURES.filter((f) => f.flag.on).flatMap((f) =>
  Object.entries(f.slots).map(([id, fill]) => ({ id, fill })),
);
function drawn(state: State, now: number) {
  for (const { id, fill } of SLOTS) {
    let out: unknown;
    try {
      out = fill({ state, now });
    } catch (e) {
      throw new Error(`slot ${id} threw`, { cause: e });
    }
    said(`slot ${id}`, out);
  }
}

function said(id: string, out: unknown) {
  walk(id, out);
  const text = JSON.stringify(out) ?? '';
  // A name's "The" in the middle of a sentence ("Your share of The realm's …", session 326) too.
  const bad = /NaN|undefined|Infinity|\{[a-zA-Z]+\}|[" (]-\d|\b(?:[a-z][a-z']*|From) The\b/.exec(text);
  if (bad) throw new Error(`${id} drew ${bad[0]}: ${text.slice(Math.max(0, bad.index - 120), bad.index + 80)}`);
}

describe('the routes and commands, in any order', () => {
  it('leave a newcomer’s save sound, and a refusal changes nothing', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e6 }), steps, (seed, plan) => play(newState(seed, T0), plan)),
      { numRuns: Number(process.env.RUNS ?? 60) },
    );
  }, 180_000);

  it('leave a veteran’s save sound in a season, its realm’s work standing, and a refusal changes nothing', () => {
    // Session 225: in a season, so the realm's work takes gifts, the Deep holds its season's omen and the realm's
    // boss bears its mark.
    const IN = SEASON_EPOCH + 10 * 86_400_000;
    const inSeason = (seed: number): State => {
      const s = { ...veteran(seed), clock: IN };
      s.features['realm-work'] = {
        season: 1,
        work: 'beacon',
        needed: 40_000_000,
        given: 1_000_000,
        mine: 0,
        givers: 1,
        finished: 0,
        thanks: null,
      };
      s.features.realm = { ...(s.features.realm as object), week: weekOf(IN), owed: null };
      return s;
    };
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e6 }), steps, (seed, plan) => play(inSeason(seed), plan, IN)),
      { numRuns: Number(process.env.RUNS ?? 60) },
    );
  }, 180_000);

  it('leave a two-year player’s save sound, and a refusal changes nothing', () => {
    // Session 325: verify's sage (Kindlings, the Deep's relics, heirlooms and tempered gear, a legend under way),
    // so the views of year two are drawn over random play too.
    const start = (seed: number) => sage({ engine } as Parameters<typeof sage>[0], newState(seed, T0 - 24 * HOUR), T0);
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e6 }), steps, (seed, plan) => play(start(seed), plan)),
      { numRuns: Number(process.env.RUNS ?? 60) },
    );
  }, 180_000);

  it('leave the oldest saves sound, and draw every view from them', () => {
    // Session 325: the kept samples of every save version (sessions 2 and 6, Woodcutting the only skill then),
    // as a player who left before every later system came back to them.
    for (const v of [1, 2]) {
      const raw = JSON.parse(
        readFileSync(new URL(`../../kernel/tests/saves/v${v}.json`, import.meta.url), 'utf8'),
      ) as unknown;
      const { doc } = load(raw, T0);
      const start = (seed: number) => ({ ...doc.state, seed });
      fc.assert(
        fc.property(fc.integer({ min: 1, max: 1e6 }), steps, (seed, plan) =>
          play(start(seed), plan, Math.max(T0, doc.state.clock)),
        ),
        { numRuns: Number(process.env.RUNS ?? 60) / 2 },
      );
    }
  }, 180_000);

  it('leave a veteran’s save sound, and a refusal changes nothing', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e6 }), steps, (seed, plan) => play(veteran(seed), plan)),
      { numRuns: Number(process.env.RUNS ?? 60) },
    );
  }, 180_000);
});
