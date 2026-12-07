// The page and the server agree (session 330): the page plays the engine a second at a time to show the lanes
// as they go, the server in one stride at the next request. From any save, played both ways, the save and the
// events must be the same; a rule that read the stride's end, or the clock rather than the moment its work
// ended, would show a page one thing and write the save another.
import { HOUR, MINUTE, seeded, type Engine, type GameEvent, type State } from '@idle-clash/kernel';
import { expect } from 'vitest';

/** A second at a time for a while, as a page seen; then strides, as a page out of sight and back. */
const STRIDES = [...Array.from({ length: 12 }, () => 1_000), 7 * MINUTE, HOUR, 3 * HOUR];

export function composes(engine: Engine, state: State, from: number, strides: readonly number[] = STRIDES): void {
  const rng = seeded(state.seed);
  const end = from + strides.reduce((a, b) => a + b, 0);
  const whole = engine.advance(state, end, rng);
  let pieces = state;
  const said: GameEvent[] = [];
  let t = from;
  for (const ms of strides) {
    const out = engine.advance(pieces, (t += ms), rng);
    pieces = out.state;
    said.push(...out.events);
  }
  expect(pieces).toEqual(whole.state);
  expect(said).toEqual(whole.events);
}
