// Session 328: a feature switched off (the owner's kill switch, session 282) leaves the rest of the game drawn
// in words. Session 282 held what the switch does to a save; here every other feature's views are drawn over a
// player two years in whose lanes were at the switched-off feature's work, after a night away and again after
// each other feature's actions are started, so a slot that reads another feature's part, or a lane's words for
// an action no longer known, is held to it.
import { createEngine, HOUR, LANE_IDS, laneKind, newState, seeded, type State } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { actionRegistry, FEATURES, type Feature } from '../src/index.ts';
import { noticeLine } from '../src/shared/recap-words.ts';
import { sage } from '../../../tools/verify/web/sage.ts';
import { engine, T0 } from './helpers/expedition.ts';

const BAD = /NaN|undefined|Infinity|\{[a-zA-Z]+\}|[" (]-\d|\b(?:of|to|on|at|by|from|against|with|for|and|the) The\b/;

function drawn(features: readonly Feature[], state: State, now: number, where: string) {
  for (const f of features)
    for (const [id, fill] of Object.entries(f.slots)) {
      let out: unknown;
      try {
        out = fill({ state, now });
      } catch (e) {
        throw new Error(`${where}: slot ${id} threw`, { cause: e });
      }
      const text = JSON.stringify(out) ?? '';
      const bad = BAD.exec(text);
      if (bad)
        throw new Error(
          `${where}: slot ${id} drew ${bad[0]}: ${text.slice(Math.max(0, bad.index - 120), bad.index + 80)}`,
        );
    }
}

describe('a feature switched off', () => {
  it('leaves every other feature drawn in words', () => {
    const start = sage({ engine } as Parameters<typeof sage>[0], newState(5, T0 - 24 * HOUR), T0);
    for (const off of FEATURES.filter((f) => f.flag.on && Object.keys(f.rules).length + Object.keys(f.slots).length)) {
      const rest = FEATURES.filter((f) => f.flag.on && f !== off);
      const playing = createEngine(actionRegistry(FEATURES, (f) => f.flag.on && f !== off));
      // The lanes at the switched-off feature's work, where it has any, then a night away.
      let s = start;
      for (const id of Object.keys(off.rules)) {
        const lane = LANE_IDS.find((l) => laneKind(l) === off.rules[id].lane)!;
        s = engine.command(s, T0, { type: 'start', lane, action: { feature: off.id, id } }, seeded(1)).state;
      }
      const night = playing.advance(s, T0 + 8 * HOUR, seeded(2));
      for (const e of night.events) {
        const line = noticeLine(e);
        if (line) expect(line.text, `${off.id} off`).not.toMatch(BAD);
      }
      drawn(rest, night.state, T0 + 8 * HOUR, `${off.id} off`);
      // Every other feature's actions started, and an hour played.
      let t = T0 + 8 * HOUR;
      let p = night.state;
      for (const f of rest)
        for (const [id, rules] of Object.entries(f.rules)) {
          const lane = LANE_IDS.find((l) => laneKind(l) === rules.lane)!;
          p = playing.command(p, (t += 1_000), { type: 'start', lane, action: { feature: f.id, id } }, seeded(3)).state;
        }
      drawn(rest, playing.advance(p, t + HOUR, seeded(4)).state, t + HOUR, `${off.id} off, the rest at work`);
    }
  }, 120_000);
});
