// A lane's chain (sessions 316 to 319): the work feeding its Next, and starting the work to come.
import type { GameEvent } from './events.ts';
import type { Rng } from './rng.ts';
import type { ActionRegistry } from './rules.ts';
import type { ActionRef, LaneId, State, StopReason } from './schema.ts';
import { setQueue } from './state.ts';

type Begin = (
  s: State,
  lane: LaneId,
  action: ActionRef,
  at: number,
  rng: Rng,
  events: GameEvent[],
) => StopReason | null;

export function chainOf(registry: ActionRegistry, begin: Begin) {
  /** Whether a lane's feeder makes what a stop ran out of (session 318), so turning back to it helps: never a
   *  stop for anything else, nor a feeder that does not say what it makes. */
  function feeds(feeder: ActionRef, why: StopReason): boolean {
    const item = why.code === 'outOfInputs' ? why.detail?.item : undefined;
    return typeof item === 'string' && !!registry(feeder)?.makes?.includes(item);
  }

  /** Starts the first of a lane's work to come that can start, each refused before it said as a stop (session
   *  240), or its feeder when that makes what one lacks: a lane never stands stopped with work to come. */
  function startQueue(
    s: State,
    lane: LaneId,
    queue: ActionRef[],
    quiet: boolean,
    at: number,
    rng: Rng,
    events: GameEvent[],
  ) {
    const l = s.lanes[lane];
    setQueue(l, []);
    for (const [i, next] of queue.entries()) {
      const refused = begin(s, lane, next, at, rng, events);
      if (!refused) {
        if (quiet) l.current!.waited = true;
        else events.push({ type: 'nextStarted', at, lane, action: next });
        setQueue(l, queue.slice(i + 1));
        return;
      }
      // Short of what its feeder makes, the feeder makes it first, this kept next (session 319).
      if (l.feeder && feeds(l.feeder, refused) && !begin(s, lane, l.feeder, at, rng, events)) {
        if (quiet) l.current!.waited = true;
        setQueue(l, queue.slice(i));
        return;
      }
      l.stopped = { reason: refused, at, action: next };
      if (!quiet) events.push({ type: 'laneStopped', at, lane, action: next, reason: refused });
    }
  }

  return { feeds, startQueue };
}
