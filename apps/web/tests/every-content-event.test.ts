// Session 328: every event drawn over every piece of content it can name. Session 327 drew every kind of event
// over a few ids each; a line built for one boss, deed, relic, legend or work can still break on another (as
// session 103's chip did on a boss), so each is raised here for every deed, find, action, boss, region and road,
// work and stage, relic and rank, heirloom, piece of gear, castle relic, fortress, legend chamber, mission, order,
// twist and pairing, skill and level, and drawn as its moment and its line in the tray and the recap.
import { FORTRESSES, RELICS, SPY_MISSIONS } from '@idle-clash/content';
import { allSkills, expeditionData, FEATURES, OPENINGS, recap, TWISTS } from '@idle-clash/features';
import type { GameEvent } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { deedList } from '../../../packages/features/src/deeds/list.ts';
import { wordsOf } from '../../../packages/features/src/deeds/content.ts';
import { allFinds } from '../../../packages/features/src/shared/catalog.ts';
import { LEGENDS } from '../../../packages/features/src/shared/castle/legend.ts';
import { DEEP_RELICS } from '../../../packages/features/src/shared/expeditions/deep-relics.ts';
import { relics } from '../../../packages/features/src/shared/expeditions/relics.ts';
import { HEIRLOOMS } from '../../../packages/features/src/shared/heirlooms.ts';
import { twistsOf } from '../../../packages/features/src/shared/season.ts';
import { WORKS, STAGES } from '../../../packages/features/src/shared/steading.ts';
import { momentsFrom } from '../src/shell/moments.ts';

const T = Date.UTC(2026, 10, 20, 9);
const BAD = /NaN|undefined|Infinity|\{[a-zA-Z]+\}|[" (]-\d|\b(?:[a-z][a-z']*|From) The\b/;
type Raw = { [K in GameEvent['type']]: Omit<Extract<GameEvent, { type: K }>, 'at'> }[GameEvent['type']];
const items = FEATURES.flatMap((f) => f.content.items ?? []);
const gear = items.filter((i) => i.kind === 'gear').map((i) => i.id);
const skills = allSkills();
const actions = FEATURES.flatMap((f) => Object.keys(f.rules).map((id) => ({ feature: f.id, id })));
const { BOSSES, ROADS } = expeditionData;
const regions = [...new Set(BOSSES.map((b) => b.region))];

/** Every event, over every piece of content it may name. */
function every(): Raw[] {
  const out: Raw[] = [];
  for (const d of deedList())
    out.push({
      type: 'deedDone',
      deed: d.id,
      name: wordsOf(d, 'name'),
      icon: d.icon,
      tier: d.tier,
      points: 10,
      mark: d.mark,
    });
  for (const f of allFinds())
    for (const first of [true, false])
      out.push({ type: 'find', skill: f.skill, item: f.item, rarity: f.rarity, first });
  for (const action of actions) for (const step of [1, 10]) out.push({ type: 'masteryStep', action, step });
  for (const skill of skills) {
    for (const level of [2, 99]) out.push({ type: 'levelUp', skill, level });
    for (const count of [1, 10]) out.push({ type: 'kindled', skill, count });
  }
  for (const b of BOSSES) {
    const drops = allFinds()
      .filter((f) => f.skill === b.id || f.feature === b.id)
      .map((f) => f.item);
    for (const won of [true, false])
      for (const challenge of [undefined, 1, 10])
        for (const drop of [null, ...drops])
          out.push({
            type: 'bossFought',
            boss: b.id,
            won,
            gold: won ? 4_200 : 0,
            drop,
            marks: won ? 12 : 0,
            first: won,
            challenge,
            record: !!challenge,
          });
    out.push({ type: 'realmFought', boss: b.id, won: true, gold: 900, marks: 2 });
    out.push({ type: 'realmFell', boss: b.id, week: '2026-11-16', strikes: 1 });
    out.push({ type: 'realmShare', boss: b.id, gold: 9_000, marks: 10 });
    for (const region of regions)
      for (const road of ROADS.map((r) => r.id))
        for (const outcome of ['won', 'lost', 'retreated'] as const)
          out.push({
            type: 'expeditionDone',
            region,
            hours: 8,
            road,
            boss: b.id,
            outcome,
            cleared: 3,
            stages: 48,
            marks: 40,
            finds: [],
          });
  }
  for (const w of WORKS)
    for (let stage = 1; stage <= STAGES; stage++) out.push({ type: 'workRaised', work: w.id, stage });
  for (const r of relics())
    for (let rank = 1; rank <= r.ranks; rank++) out.push({ type: 'relicRaised', relic: r.id, rank });
  for (const r of DEEP_RELICS) for (const rank of [1, 40]) out.push({ type: 'relicRaised', relic: r, rank });
  for (const h of HEIRLOOMS) out.push({ type: 'heirloomForged', item: h.item });
  for (const g of gear) for (let step = 1; step <= 5; step++) out.push({ type: 'gearTempered', item: g, step });
  for (const f of allFinds().filter((x) => x.rarity === 'rare'))
    for (const count of [undefined, 3])
      out.push({
        type: 'findUsed',
        item: f.item,
        action: actions.find((a) => a.feature === f.feature) ?? actions[0],
        completions: 500,
        count,
      });
  for (const r of RELICS)
    for (const masterstroke of [true, false])
      out.push({ type: 'castleTempered', relic: r.id, tempers: 3, masterstroke });
  for (let tier = 1; tier <= FORTRESSES.length * 2; tier++)
    for (const won of [true, false])
      for (const spoils of [undefined, 'armoury', 'hoard'] as const)
        out.push({
          type: 'castleIncursion',
          fortress: FORTRESSES[(tier - 1) % FORTRESSES.length].id,
          tier,
          won,
          marks: 9,
          spoils,
        });
  for (const legend of LEGENDS)
    for (let chamber = 0; chamber < 8; chamber++)
      for (const won of [true, false])
        out.push({ type: 'castleLegend', legend, chamber, won, marks: 10, taken: won && chamber === 7 });
  for (const m of SPY_MISSIONS)
    for (const foe of ['', 'Alder', 'stronghold:3', 'fortress:4', 'legend:2:3'])
      for (const success of [true, false]) out.push({ type: 'castleSpied', foe, mission: m.id, success });
  for (const id of ['strongholds', 'drill', 'incursion', 'dig', 'spy', 'lord'])
    for (const all of [true, false]) out.push({ type: 'castleOrders', orders: [id], all, marks: 6 });
  for (const tw of TWISTS) out.push({ type: 'seasonOpened', number: 2, twist: tw.id, last: 14 });
  for (let number = 7; number < 22; number++) {
    const [a, b] = twistsOf(number);
    out.push({ type: 'seasonOpened', number, twist: a.id, pair: b.id, last: 0 });
  }
  for (const o of OPENINGS) out.push({ type: 'opened', what: o.id });
  // A press's own answers too (session 329: a gift to the realm's work read "Given to The beacon on the hill").
  for (const work of ['beacon', 'bridge', 'great-hall'])
    for (const season of [1, 7]) {
      out.push({ type: 'realmGiven', season, work, worth: 1_000_000 });
      for (let stage = 1; stage <= 5; stage++) out.push({ type: 'realmWorkStage', season, work, stage });
    }
  for (const f of allFinds().filter((x) => x.rarity === 'uncommon'))
    out.push({ type: 'pedlarPaid', item: f.item, count: 3, gold: 900, favour: 12 });
  for (const from of ['', 'Alder'])
    for (const grade of ['plain', 'stocked', 'rich', 'lucky'])
      out.push({ type: 'giftOpened', gift: 1, from, cache: { grade, items: [{ item: 'gold', count: 2_000 }] } });
  return out;
}

describe('every event over every piece of content', () => {
  it('is drawn in words, as its moment and its line', () => {
    const all = every();
    expect(all.length).toBeGreaterThan(2_000);
    for (const raw of all) {
      const e = { ...raw, at: T };
      const where = JSON.stringify(e);
      const [m] = momentsFrom([e], T - 1, FEATURES);
      if (m) for (const w of [m.title, m.body ?? '']) expect(w, where).not.toMatch(BAD);
      const line = recap.noticeLine(e);
      if (line) expect(line.text, where).not.toMatch(BAD);
      for (const l of recap.recapLines({ from: T - 1_000, to: T, events: [e], uncommon: 0, items: {}, xp: {} }, [e]))
        expect(l.text, where).not.toMatch(BAD);
    }
  });
});
