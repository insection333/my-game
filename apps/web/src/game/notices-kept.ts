// The notices the page keeps as the live channel tells it what a change brought (session 327): only what the tray
// draws joins them, newest first, the newest hundred kept as the server keeps them. Every event of a change came
// in before, so a first press after a night away, its advance bringing hundreds of finds and levels, pushed the
// tray's sieges and letters out of the page's hundred until it was loaded again.
import { recap } from '@idle-clash/features';
import type { GameEvent } from '@idle-clash/kernel';

export const NOTICES_KEPT = 100;

export const keptNotices = (events: readonly GameEvent[], prior: readonly GameEvent[]): GameEvent[] =>
  [...events.filter(recap.isNotice).reverse(), ...prior].slice(0, NOTICES_KEPT);

/** The server's notices read again (session 330), with what the channel told since that read was made: a notice
 *  newer than any the read holds is kept before them. */
export function rereadNotices(read: readonly GameEvent[], held: readonly GameEvent[]): GameEvent[] {
  const newest = read[0]?.at ?? 0;
  return [...held.filter((e) => e.at > newest), ...read].slice(0, NOTICES_KEPT);
}
