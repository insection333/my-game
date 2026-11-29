// Setting a boss's challenge (session 307): any level from none up to one above the best beaten, while the
// lane is not fighting that boss (its fight is settled at the level it began at).
import type { GameEvent, State } from '@idle-clash/kernel';
import { challengeTop } from '../shared/expeditions/challenge.ts';
import { BOSSES } from '../shared/expeditions/data.ts';
import { roundOn } from '../shared/expeditions/round.ts';
import { expeditionsOf, setExpeditions } from '../shared/expeditions/state.ts';

export type ChallengeResult = { ok: true } | { ok: false; reason: 'unknown' | 'locked' | 'tooHigh' | 'fighting' };
type Answer = { state: State; result: ChallengeResult; events: GameEvent[] };

export function setChallenge(state: State, boss: string, level: number): Answer {
  const no = (reason: Extract<ChallengeResult, { ok: false }>['reason']): Answer => ({
    state,
    result: { ok: false, reason },
    events: [],
  });
  if (!BOSSES.some((b) => b.id === boss)) return no('unknown');
  const top = challengeTop(state, boss);
  if (top === 0) return no('locked');
  if (level > top) return no('tooHigh');
  const run = state.lanes.combat.current;
  const on =
    run?.action.feature === 'expeditions' &&
    (run.action.id === boss || (run.action.id === 'bosses' && roundOn(state, run.startedAt) === boss));
  if (on) return no('fighting');
  const e = expeditionsOf(state);
  const rest = Object.fromEntries(Object.entries(e.challenge ?? {}).filter(([id]) => id !== boss));
  const out = structuredClone(state);
  setExpeditions(out, { ...e, challenge: level > 0 ? { ...rest, [boss]: level } : rest });
  return { state: out, result: { ok: true }, events: [] };
}
