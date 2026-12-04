// Session 327: every kind of event the game raises, the server's own among them (a climb on every kind of
// ladder, a rival passing, the castle's battles, the realm's boss and work, cheers and gifts), drawn as its
// moment and as its line in the tray and the recap, over its edge cases (a name emptied as its account went,
// nothing paid, one of a thing, every outcome). The random plays reach only what a save's own presses raise.
import { expeditionData, FEATURES, OPENINGS, recap, TWISTS } from '@idle-clash/features';
import { NOTABLE_EVENTS, type GameEvent } from '@idle-clash/kernel';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { momentsFrom } from '../src/shell/moments.ts';

const T = Date.UTC(2026, 10, 20, 9);
const BAD = /NaN|undefined|Infinity|\{[a-zA-Z]+\}|[" (]-\d|\b(?:[a-z][a-z']*|From) The\b/;
const bosses = expeditionData.BOSSES.map((b) => b.id);
const name = fc.constantFrom('', 'Alder', 'MightyWoodwarden');
const n = fc.constantFrom(0, 1, 2, 1_234_567);
const ladder = fc.constantFrom(
  'total',
  'woodcutting',
  'hitpoints',
  'season:1',
  'season:12',
  'deep:2026-11-16',
  'kindlings:all',
);
const legend = fc.constantFrom('the-drowned-throne', 'the-stag-kings-hall', 'the-last-bastion');

/** One of every kind the server keeps as a notice or the page says as a moment. */
const event: fc.Arbitrary<GameEvent> = fc.oneof(
  fc
    .record({ skill: fc.constantFrom('woodcutting', 'magic'), level: fc.constantFrom(2, 99) })
    .map((e) => ({ type: 'levelUp' as const, at: T, ...e })),
  fc
    .record({
      deed: fc.constant('woodcutting-10'),
      name: fc.constant('Woodcutting 10'),
      icon: fc.constantFrom(null, 'pine-logs'),
      tier: fc.constantFrom('easy', 'hard', 'elite', 'master'),
      points: n,
      mark: fc.constantFrom(undefined, '10'),
    })
    .map((e) => ({ type: 'deedDone' as const, at: T, ...e })),
  fc
    .record({ goal: fc.constant('chop-a-pine'), name: fc.constantFrom(undefined, 'Woodcutting: Pine tree ×50') })
    .map((e) => ({ type: 'goalDone' as const, at: T, ...e })),
  fc
    .record({ skill: fc.constantFrom('woodcutting', 'hitpoints'), count: fc.constantFrom(1, 10) })
    .map((e) => ({ type: 'kindled' as const, at: T, ...e })),
  fc
    .record({
      foe: name,
      outcome: fc.constantFrom('repelled', 'graze', 'decisive'),
      gold: n,
      marks: n,
      rout: fc.boolean(),
    })
    .map((e) => ({ type: 'castleSiege' as const, at: T, ...e })),
  fc
    .record({ foe: name, outcome: fc.constantFrom('repelled', 'graze', 'decisive'), lost: n, marks: n })
    .map((e) => ({ type: 'castleBesieged' as const, at: T, ...e })),
  fc.record({ foe: name, marks: n }).map((e) => ({ type: 'castleSpyCaught' as const, at: T, ...e })),
  fc
    .record({ foe: name, mission: fc.constantFrom('scout', 'poison', 'sabotage', 'forge'), success: fc.boolean() })
    .map((e) => ({ type: 'castleSpied' as const, at: T, ...e })),
  fc
    .record({
      fortress: fc.constantFrom('ashen-redoubt', 'hollow-crown-hold'),
      tier: fc.constantFrom(1, 10),
      won: fc.boolean(),
      marks: n,
      spoils: fc.constantFrom(undefined, 'armoury' as const, 'hoard' as const),
    })
    .map((e) => ({ type: 'castleIncursion' as const, at: T, ...e })),
  fc
    .record({ legend, chamber: fc.constantFrom(0, 4, 7), won: fc.boolean(), marks: n, taken: fc.boolean() })
    .map((e) => ({ type: 'castleLegend' as const, at: T, ...e })),
  fc
    .record({
      orders: fc.constantFrom(['strongholds'], ['spy', 'dig', 'drill']).map((o) => [...o]),
      all: fc.boolean(),
      marks: n,
    })
    .map((e) => ({ type: 'castleOrders' as const, at: T, ...e })),
  fc
    .record({
      relic: fc.constantFrom('banner-of-the-first-king', 'tidings-stone'),
      tempers: fc.constantFrom(1, 20),
      masterstroke: fc.boolean(),
    })
    .map((e) => ({ type: 'castleTempered' as const, at: T, ...e })),
  fc
    .record({ skill: ladder, place: fc.constantFrom(1, 2, 3, 47), band: fc.constantFrom(1, 3, 10, 50, 100) })
    .map((e) => ({ type: 'rankUp' as const, at: T, ...e })),
  fc
    .record({ skill: ladder, foe: name, place: fc.constantFrom(1, 2, 3, 101) })
    .map((e) => ({ type: 'passedBy' as const, at: T, ...e })),
  fc
    .record({ boss: fc.constantFrom(...bosses), won: fc.boolean(), gold: n, marks: n })
    .map((e) => ({ type: 'realmFought' as const, at: T, ...e })),
  fc
    .record({ boss: fc.constantFrom(...bosses), week: fc.constant('2026-11-16'), strikes: fc.constantFrom(1, 2, 40) })
    .map((e) => ({ type: 'realmFell' as const, at: T, ...e })),
  fc
    .record({ boss: fc.constantFrom(...bosses), gold: n, marks: n })
    .map((e) => ({ type: 'realmShare' as const, at: T, ...e })),
  fc
    .record({
      season: fc.constantFrom(1, 7),
      work: fc.constantFrom('beacon' as const, 'bridge' as const, 'great-hall' as const),
      stage: fc.constantFrom(1, 5),
    })
    .map((e) => ({ type: 'realmWorkStage' as const, at: T, ...e })),
  fc
    .record({ from: name, occasion: fc.constant('rank' as const), detail: ladder, place: fc.constantFrom(1, 3, 50) })
    .map((e) => ({ type: 'cheered' as const, at: T, ...e })),
  fc
    .record({ from: name, occasion: fc.constant('legend' as const), detail: legend, place: fc.constant(0) })
    .map((e) => ({ type: 'cheered' as const, at: T, ...e })),
  fc
    .record({
      from: name,
      occasion: fc.constant('strike' as const),
      detail: fc.constantFrom(...bosses),
      place: fc.constant(0),
    })
    .map((e) => ({ type: 'cheered' as const, at: T, ...e })),
  fc.record({ from: name }).map((e) => ({ type: 'giftCame' as const, at: T, ...e })),
  fc
    .record({ number: fc.constantFrom(1, 7, 40), twist: fc.constantFrom(...TWISTS.map((x) => x.id)), last: n })
    .map((e) => ({ type: 'seasonOpened' as const, at: T, ...e })),
  fc
    .record({ what: fc.constantFrom(...OPENINGS.map((o) => o.id)) })
    .map((e) => ({ type: 'opened' as const, at: T, ...e })),
  fc
    .record({
      depth: fc.constantFrom(9, 29),
      from: fc.constantFrom(0, 10),
      deepest: fc.constantFrom(1, 30),
      record: fc.boolean(),
      marks: n,
      outcome: fc.constantFrom('retreated' as const, 'lost' as const, 'surfaced' as const),
    })
    .map((e) => ({ type: 'deepDone' as const, at: T, ...e })),
  fc
    .record({ foe: fc.constantFrom('hollow-rat', 'orc-raider'), elite: fc.boolean(), gold: n, marks: n })
    .map((e) => ({ type: 'bountyDone' as const, at: T, ...e })),
);

/** What reaches the tray as the server keeps it (apps/server's isNotice): every notable kind but the presses
 *  their moment answers, and a rival passing. */
const PRESSES = ['workRaised', 'findUsed', 'relicRaised', 'giftOpened'];
const inTray = (e: GameEvent) =>
  (NOTABLE_EVENTS.includes(e.type) && !PRESSES.includes(e.type)) || e.type === 'passedBy';

describe('every event the game raises', () => {
  it('is drawn as its moment and its line, in words', () => {
    fc.assert(
      fc.property(event, (e) => {
        if (inTray(e)) {
          const line = recap.noticeLine(e);
          expect(line, e.type).not.toBeNull();
          expect(line!.text, JSON.stringify(e)).not.toMatch(BAD);
          expect(line!.text.trim()).not.toBe('');
          const away = recap.recapLines({ from: T - 1_000, to: T, events: [], uncommon: 0, items: {}, xp: {} }, [e]);
          for (const l of away) expect(l.text, JSON.stringify(e)).not.toMatch(BAD);
        }
        if (NOTABLE_EVENTS.includes(e.type)) {
          const [m] = momentsFrom([e], T - 1, FEATURES);
          expect(m?.title, JSON.stringify(e)).toBeTruthy();
          for (const w of [m.title, m.body ?? '']) expect(w, JSON.stringify(e)).not.toMatch(BAD);
        }
      }),
      { numRuns: Number(process.env.RUNS ?? 2_000) },
    );
  });

  it('is drawn in words beside others raised with it', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(event, fc.integer({ min: 0, max: 8_000 })), { minLength: 2, maxLength: 9 }),
        (xs) => {
          const events = xs.map(([e, ms]) => ({ ...e, at: T + ms }));
          for (const m of momentsFrom(events, T - 1, FEATURES)) {
            expect(m.title, JSON.stringify(events)).toBeTruthy();
            for (const w of [m.title, m.body ?? '']) expect(w, JSON.stringify(events)).not.toMatch(BAD);
          }
        },
      ),
      { numRuns: Number(process.env.RUNS ?? 500) },
    );
  });
});
