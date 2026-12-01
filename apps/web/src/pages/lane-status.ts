// A row's place in the lanes, said on the row (session 124): the action a lane runs is "In your lane", the
// one a lane takes next "Next in your lane", where a queued row only greyed its Next and said nothing.
import { t } from '@idle-clash/content';
import { actionKey, LANE_IDS, queueOf, type ActionRef, type State } from '@idle-clash/kernel';

export function laneStatus(state: State, action: ActionRef): string | null {
  const key = actionKey(action);
  const lanes = LANE_IDS.map((l) => state.lanes[l]);
  if (lanes.some((l) => l.current && actionKey(l.current.action) === key)) return t('action.working');
  // Any of the three a lane holds to come (session 240).
  if (lanes.some((l) => queueOf(l).some((a) => actionKey(a) === key))) return t('action.queued');
  // The work feeding the one a lane runs, which it goes back to as that runs dry (session 317).
  if (lanes.some((l) => l.current && l.feeder && !l.next && actionKey(l.feeder) === key)) return t('action.queued');
  return null;
}
