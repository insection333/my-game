// Session 329: every castle report drawn as its card and its account's line, over every stronghold's name, every
// fortress, every legend chamber and every spy mission, at every outcome, and read for a name's "The" left in the
// middle of a sentence ("Your siege on The Grey Banner") and the other faults the random plays look for. The
// reports are written by the server, so no random play of the rules draws them.
import { FORTRESSES, SPY_MISSIONS } from '@idle-clash/content';
import { describe, expect, it } from 'vitest';
import { LEGENDS } from '../../../packages/features/src/shared/castle/legend.ts';
import { cardOf } from '../src/pages/castle/report-model.ts';
import { readReport } from '../src/pages/castle/Reports.tsx';

const BAD = /NaN|undefined|Infinity|\{[a-zA-Z]+\}|[" (]-\d|\b(?:[a-z][a-z']*|From) The\b/;
const ME = 'me';
const at = Date.UTC(2026, 11, 4, 9);
const OUTCOMES = ['repelled', 'graze', 'decisive'];

function reports() {
  const out: { kind: string; data: Record<string, unknown>; foeName: string | null }[] = [];
  for (const outcome of OUTCOMES) {
    out.push({
      kind: 'siegeOut',
      data: { foe: 'k', outcome, gold: 1_200, marks: 14, attack: 9, defense: 7 },
      foeName: 'Keeper',
    });
    out.push({ kind: 'siegeIn', data: { foe: 'k', outcome, raided: 5_000, marks: 3 }, foeName: null });
    for (let first = 0; first < 8; first++)
      for (let second = 0; second < 8; second++)
        out.push({
          kind: 'mercenary',
          data: { merc: { id: `merc:2026-12-04:${first % 5}`, first, second }, outcome, marks: 10 },
          foeName: null,
        });
  }
  for (let tier = 1; tier <= FORTRESSES.length; tier++)
    for (const won of [true, false])
      out.push({
        kind: 'incursion',
        data: { fortress: FORTRESSES[tier - 1].id, tier, won, spoils: won ? 'hoard' : undefined, marks: 9 },
        foeName: null,
      });
  for (const legend of LEGENDS)
    for (let chamber = 0; chamber < 8; chamber++)
      for (const won of [true, false])
        out.push({ kind: 'legend', data: { legend, chamber, won, marks: 10 }, foeName: null });
  for (const m of SPY_MISSIONS)
    for (const foe of ['k', 'stronghold:2', 'fortress:3', 'legend:2:4'])
      for (const success of [true, false]) {
        out.push({ kind: 'spyOut', data: { foe, mission: m.id, success }, foeName: foe === 'k' ? 'Keeper' : null });
        out.push({ kind: 'spyIn', data: { foe, mission: m.id, marks: 2 }, foeName: foe === 'k' ? 'Keeper' : null });
      }
  return out.map((r, id) => ({ id, at: at + id, ...r }));
}

describe('every castle report', () => {
  it('is drawn in words, as its card and its account', () => {
    for (const r of reports()) {
      const where = JSON.stringify(r);
      const card = cardOf(r, ME);
      if (card)
        for (const w of [card.title, card.word, ...card.spoils.map((s) => s.text)]) expect(w, where).not.toMatch(BAD);
      const read = readReport(r);
      for (const w of [read.line, ...read.facts]) expect(w, where).not.toMatch(BAD);
    }
  });
});
