// Expeditions and bosses (docs/EXPANSION.md, step 16): runs into a region for 1 to 8 hours in the Combat
// lane, each a route of fight stages, caches and camps drawn fresh, with twists and a fork, ending in
// the region's boss; each boss fought alone once a day; and relics bought with the marks they pay.
// Home: the Expeditions tab of the Combat page.
import { z } from 'zod';
import { defineFeature, defineRoute, type Json } from '../define.ts';
import { bossLog, relicsView } from './relics-view.ts';
import { abandon, buyRelic, setAgain, setOut } from './routes.ts';
import { planRound, roundView } from './round.ts';
import { RULES } from './rules.ts';
import { CONTENT } from './content.ts';
import { bossRows, expeditionView } from './views.ts';
import { realmView, takeShare } from './realm.ts';
import { expeditionErrands } from './errands.ts';
import { trade } from './trade.ts';
import { setChallenge } from './challenge.ts';
import { descend, surfaceNow } from './deep.ts';
import { deepView } from './deep-view.ts';
import { raiseDeepRelic } from './deep-relics.ts';

export type { BossRow, ExpeditionView, RegionTab, RouteView, RunView, StageChip, TwistView } from './views.ts';
export type { RelicRow, RelicsView } from './relics-view.ts';
export type { TradeView } from './trade.ts';
export { marksText } from './trade.ts';
export type { RealmView } from './realm.ts';
export type { RoundView } from './round.ts';
export type { DeepView } from './deep-view.ts';
export type { DeepRelicRow } from './deep-relics.ts';
export { routeView } from './views.ts';

export const expeditions = defineFeature({
  id: 'expeditions',
  flag: { on: true, note: 'Expeditions, bosses and relics since session 16' },
  content: CONTENT,
  effects: [],
  stops: [
    'expeditionHome',
    'deepHome',
    'bossRested',
    'realmRested',
    'needsTotal',
    'roundDone',
    'noWeapon',
    'tooHurt',
    'hitpointsTooLow',
    'storehouseFull',
  ],
  rules: RULES,
  routes: {
    setOut: defineRoute({
      input: z
        .object({
          region: z.enum(['march', 'fen', 'peaks']),
          hours: z.union([z.literal(1), z.literal(2), z.literal(4), z.literal(8)]),
          road: z.string().regex(/^[a-z][a-z-]{0,31}$/),
        })
        .strict(),
      example: { region: 'march' as const, hours: 1 as const, road: 'high-pass' },
      run: (state, input) => setOut(state, input.region, input.hours, input.road),
    }),
    // Whether a run home with its boss beaten sets out again (session 239).
    again: defineRoute({
      input: z.object({ on: z.boolean() }).strict(),
      example: { on: false },
      run: (state, input) => setAgain(state, input.on),
    }),
    // A boss's challenge level (session 307).
    challenge: defineRoute({
      input: z.object({ boss: z.string().max(64), level: z.number().int().min(0).max(10) }).strict(),
      example: { boss: 'barrow-king', level: 1 },
      run: (state, input) => setChallenge(state, input.boss, input.level),
    }),
    // The day's bosses (session 239): the fights set for today, then started in the Combat lane.
    round: defineRoute({
      input: z.object({}).strict(),
      example: {},
      run: (state, _input, now) => planRound(state, now),
    }),
    abandon: defineRoute({
      input: z.object({}).strict(),
      example: {},
      run: (state) => abandon(state),
    }),
    // The Deep (session 212): a descent begun from the deepest waystone, and surfacing from it.
    descend: defineRoute({
      input: z.object({}).strict(),
      example: {},
      run: (state) => descend(state),
    }),
    surface: defineRoute({
      input: z.object({}).strict(),
      example: {},
      run: (state, _input, now) => surfaceNow(state, now),
    }),
    // The Deep's relics (session 215): a rank raised with marks.
    deepRelic: defineRoute({
      input: z.object({ relic: z.string().regex(/^[a-z][a-z-]{0,63}$/) }).strict(),
      example: { relic: 'deep-satchel' },
      run: (state, input, now) => raiseDeepRelic(state, input.relic, now),
    }),
    share: defineRoute({
      input: z.object({}).strict(),
      example: {},
      run: (state, _input, now) => takeShare(state, now),
    }),
    // The quartermaster (session 191): marks for gold once every relic is raised.
    trade: defineRoute({
      input: z.object({ lots: z.number().int().min(1).max(1_000_000) }).strict(),
      example: { lots: 1 },
      run: (state, input) => trade(state, input.lots),
    }),
    relic: defineRoute({
      input: z.object({ relic: z.string().regex(/^[a-z][a-z-]{0,63}$/) }).strict(),
      example: { relic: 'hearthstone' },
      run: (state, input, now) => buyRelic(state, input.relic, now),
    }),
  },
  slots: {
    'combat.expedition': ({ state, now }) => expeditionView(state, now) as unknown as Json,
    'combat.bosses': ({ state, now }) => bossRows(state, now) as unknown as Json,
    'combat.realm': ({ state, now }) => realmView(state, now) as unknown as Json,
    'combat.round': ({ state, now }) => roundView(state, now) as unknown as Json,
    'combat.relics': ({ state }) => relicsView(state) as unknown as Json,
    'combat.deep': ({ state, now }) => deepView(state, now) as unknown as Json,
    'hearth.errands': ({ state, now }) => expeditionErrands(state, now) as unknown as Json,
    'collection.log': ({ state, now }) => bossLog(state, now) as unknown as Json,
  },
  help: { title: 'help.expeditions.title', body: 'help.expeditions.body' },
});
