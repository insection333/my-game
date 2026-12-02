// Giving to the realm's work (session 218; its numbers in shared/realm-work.ts): gold, or all of a material
// held but the pedlar's lot of the day, at its price, never one locked in the Storehouse, and never more than
// the work still needs; refused once the season's work stands finished. The server counts what is given.
import { countOf, take, type GameEvent, type State } from '@idle-clash/kernel';
import { itemOf } from '../shared/catalog.ts';
import { pedlarKeeps } from '../shared/pedlar-lots.ts';
import { realmWorkIn, realmWorkOf } from '../shared/realm-work.ts';
import { seasonAt } from '../shared/season.ts';
import { isLocked } from '../shared/storehouse.ts';

type Answer<R> = { state: State; result: R; events: GameEvent[] };
export type GiveResult =
  | { ok: true; worth: number }
  | { ok: false; reason: 'noSeason' | 'finished' | 'nothing' | 'short' | 'notMaterial' | 'locked' };

/** Whether an item can be given: a material (a resource) with a price. */
export const givable = (item: string): boolean => {
  const def = itemOf(item);
  return def?.kind === 'resource' && def.value > 0;
};

export function give(state: State, gift: { gold?: number; item?: string }, now: number): Answer<GiveResult> {
  const no = (reason: Exclude<GiveResult, { ok: true }>['reason']): Answer<GiveResult> => ({
    state,
    result: { ok: false, reason },
    events: [],
  });
  const season = seasonAt(now);
  if (!season) return no('noSeason');
  const m = realmWorkOf(state);
  if (m && m.season === season.number && m.given >= m.needed) return no('finished');
  // What the work still needs (session 321: a gift past it was taken and lost); no cap without the server's word.
  const left = m && m.season === season.number ? m.needed - m.given : Infinity;
  const asked = gift.gold ?? 0;
  const item = gift.item ?? null;
  if (item !== null && !givable(item)) return no('notMaterial');
  // A material locked in the Storehouse is kept (session 264: Give all gave the whole of it).
  if (item !== null && isLocked(state, item)) return no('locked');
  // The pedlar's lot of the day is kept back (session 226): Give all gives the rest.
  const spare = item ? countOf(state, item) - pedlarKeeps(state, now, item) : 0;
  if (asked <= 0 && spare <= 0) return no('nothing');
  if (asked > countOf(state, 'gold')) return no('short');
  const gold = Math.min(asked, left);
  const count = item ? Math.min(spare, Math.ceil((left - gold) / itemOf(item)!.value)) : 0;
  const out = structuredClone(state);
  if (gold > 0) take(out, 'gold', gold);
  if (item && count > 0) take(out, item, count);
  const worth = gold + (item ? itemOf(item)!.value * count : 0);
  const work = realmWorkIn(season.number);
  return {
    state: out,
    result: { ok: true, worth },
    events: [{ type: 'realmGiven', at: now, season: season.number, work, worth }],
  };
}
