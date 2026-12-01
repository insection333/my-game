// A lane making bars for what it then forges (sessions 316 to 318), with the game's own numbers: a staff takes a
// bar and pine logs. The lane smelts the bars the staffs take; once the logs run out it stops, said, where it
// turned back to smelting and smelted every bar the ore allowed, saying nothing.
import { XP_TABLE } from '@idle-clash/content';
import { createEngine, HOUR, newState, seeded, type Command, type State } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { actionRegistry, FEATURES } from '../src/index.ts';

const T0 = Date.UTC(2026, 11, 2, 9);
const engine = createEngine(actionRegistry(FEATURES, () => true));
const run = (s: State, c: Command) => {
  const out = engine.command(s, T0, c, seeded(318));
  expect(out.result).toEqual({ ok: true });
  return out.state;
};

describe('a lane making bars for the staffs it forges', () => {
  it('forges a staff for each log, and stops, said, when the logs run out', () => {
    let s: State = {
      ...newState(318, T0),
      skills: { smithing: { xp: XP_TABLE[20] } },
      items: { 'copper-ore': 2_000, 'pine-logs': 30 },
    };
    s = run(s, { type: 'start', lane: 'artisan', action: { feature: 'smithing', id: 'copper-bar' } });
    s = run(s, {
      type: 'queueNext',
      lane: 'artisan',
      action: { feature: 'smithing', id: 'copper-staff' },
      feeds: true,
    });
    const { state, events } = engine.advance(s, T0 + 2 * HOUR, seeded(318));
    expect(state.items['copper-staff']).toBeGreaterThanOrEqual(30);
    // The bars smelted are those the staffs took (two a staff, fewer as a perk keeps some) and one staff's worth to
    // spare at most, not every bar the ore allows.
    expect(2_000 - (state.items['copper-ore'] ?? 0)).toBeLessThanOrEqual(62);
    expect(state.items['copper-bar'] ?? 0).toBeLessThanOrEqual(2);
    expect(state.lanes.artisan.stopped?.reason).toEqual({ code: 'outOfInputs', detail: { item: 'pine-logs' } });
    expect(events.filter((e) => e.type === 'laneStopped')).toHaveLength(1);
  });
});
