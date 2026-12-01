// What a stopped lane offers to put itself right, besides doing again what it did (session 309, split from
// Lanes.tsx): making the ingredient it lacks and then taking up again what it stopped on, or bringing it in
// from the Gathering lane where no lane brings it; and whether another lane is bringing it already.
import { midSentence, t } from '@idle-clash/content';
import type { Feature } from '@idle-clash/features';
import { countOf, LANE_IDS, type ActionRef, type LaneId, type State } from '@idle-clash/kernel';

import type { CanStart } from './Lanes.tsx';
const actionName = (a: { feature: string; id: string }) => t(`action.${a.feature}.${a.id}`);

/** A lane out of an ingredient it can make itself, now: the copper bar a sword wanted, the ore held to smelt
 *  it (session 147: a newcomer was sent to the bar's panel, then Smithing, then its row). */
export function makeOf(
  features: readonly Feature[],
  lane: LaneId,
  stopped: State['lanes'][LaneId]['stopped'],
  canStart?: CanStart,
): { label: string; action: ActionRef; then?: ActionRef } | undefined {
  const item = stopped?.reason.code === 'outOfInputs' ? stopped.reason.detail?.item : undefined;
  if (typeof item !== 'string' || !canStart) return undefined;
  for (const f of features) {
    const made = f.content.actions?.find((a) => a.gives?.[0]?.item === item);
    const action = made && { feature: f.id, id: made.id };
    if (action && canStart(lane, action)) {
      // Make it, then take up again what the lane stopped on (session 309): a newcomer's forge pressed Make
      // copper bar, smelted the night through and never went back to the sword.
      const then = stopped?.action;
      return then
        ? {
            label: t('lane.makeThen', { item: midSentence(t(`item.${item}`)), then: midSentence(actionName(then)) }),
            action,
            then,
          }
        : { label: t('lane.make', { item: midSentence(t(`item.${item}`)) }), action };
    }
  }
  return undefined;
}

/** A lane out of an ingredient the Gathering lane can bring in, while no lane is bringing it (session 309): the
 *  review's forge stood "Out of copper ore" most nights, the ore mined only in the fire's lane, which goes out
 *  when the player leaves. Out of what is made from such an ingredient (a bar, smelted from ore), the ingredient
 *  is offered (session 310: the replayed week's forge stood "Out of copper bar" for three days with only Where
 *  to get copper bar, the ore to smelt it gone), the one it is short of (session 311: out of bronze bars with the
 *  copper held, the copper was offered). */
export function gatherOf(
  state: State,
  features: readonly Feature[],
  lane: LaneId,
  stopped: State['lanes'][LaneId]['stopped'],
  canStart?: CanStart,
): { label: string; action: ActionRef } | undefined {
  const item = stopped?.reason.code === 'outOfInputs' ? stopped.reason.detail?.item : undefined;
  if (typeof item !== 'string' || !canStart || lane === 'gathering') return undefined;
  const actions = features.flatMap((f) => (f.content.actions ?? []).map((a) => ({ feature: f.id, a })));
  const maker = actions.find(({ a }) => a.takes?.length && a.gives?.[0]?.item === item);
  const short = (maker?.a.takes ?? []).filter((g) => countOf(state, g.item) < g.count).map((g) => g.item);
  const wanted = [item, ...short];
  for (const want of wanted)
    for (const { feature, a } of actions) {
      if (a.takes?.length || a.gives?.[0]?.item !== want) continue;
      const action = { feature, id: a.id };
      if (canStart('gathering', action))
        return { label: t('lane.gather', { item: midSentence(t(`item.${want}`)) }), action };
    }
  return undefined;
}

/** Whether a lane out of an ingredient will have it brought in: another lane is making it now, and the
 *  engine starts the waiting lane again as it comes (session 149); or the lane makes it itself from its feeder, the
 *  work that ran dry before it, whose own ingredient another lane is making (session 316: "smelt, then forge"). */
export function comingIn(
  state: State,
  features: readonly Feature[],
  reason: { code: string; detail?: Record<string, string | number> },
  feeder?: ActionRef,
): boolean {
  const item = reason.code === 'outOfInputs' ? reason.detail?.item : undefined;
  if (typeof item !== 'string') return false;
  if (beingMade(state, features, item)) return true;
  const fed = feeder && contentOf(features, feeder);
  return (
    !!fed?.gives?.some((g) => g.item === item) && (fed.takes ?? []).some((g) => beingMade(state, features, g.item))
  );
}

const contentOf = (features: readonly Feature[], a: ActionRef) =>
  features.find((f) => f.id === a.feature)?.content.actions?.find((x) => x.id === a.id);

/** Whether a lane is making an item now. */
const beingMade = (state: State, features: readonly Feature[], item: string) =>
  LANE_IDS.some((id) => {
    const a = state.lanes[id].current?.action;
    return !!a && !!contentOf(features, a)?.gives?.some((g) => g.item === item);
  });
