// How a goal reads on the Hearth: one row each, with its progress, its reward and one button (start
// its action, run a feature's route, or claim it). Shared by First steps and the ladder after them.
import { midSentence, t } from '@idle-clash/content';
import {
  actionKey,
  countOf,
  LANE_IDS,
  laneFor,
  type ActionRef,
  type Command,
  type LaneId,
  type LaneKind,
  type State,
} from '@idle-clash/kernel';
import type { Json } from '../define.ts';
import { skillActions } from '../shared/catalog.ts';
import { noRoom } from '../shared/storehouse.ts';

export interface GoalRow {
  id: string;
  name: string;
  reward: string;
  progress: number;
  /** "34 of 60" for goals that count (not First steps). */
  count?: string;
  state: 'todo' | 'working' | 'ready' | 'claimed';
  /** What its button does: start the step's action, or claim it. Null when there is nothing to press. */
  button:
    | { label: string; command: Command }
    | { label: string; claim: string }
    | { label: string; route: { feature: string; route: string; input: Json } }
    | null;
  note: string | null;
  /** Today's other goal (session 306): what Swap would set instead, once a day. */
  alt?: { text: string; route: { feature: string; route: string; input: Json } };
  /** The week's contract's tasks (session 172), each with its count and, once a week, Swap. */
  parts?: {
    text: string;
    count: string;
    done: boolean;
    swap: { feature: string; route: string; input: Json } | null;
  }[];
}

export interface GoalsView {
  title: string;
  /** "2 of 6 done" while on First steps; null afterwards. */
  progress: string | null;
  rows: GoalRow[];
  /** The page asks the server to make the goals it lacks (new short goals, today's daily goal). */
  refresh: boolean;
  /** "Claim all 3", while two goals or more are ready (session 242). */
  claimAll: string | null;
}

const LANE_NAMES: Record<LaneId, string> = {
  gathering: 'lane.gathering',
  gathering2: 'lane.gathering2',
  artisan: 'lane.artisan',
  combat: 'lane.combat',
};

/** The lane already doing this action, if any: running it, or in a chain that feeds its Next (session 317: a lane
 *  making the bars for the sword it then forges is at work on both, and Start on the sword's goal broke the chain). */
export const workingIn = (state: State, action: ActionRef): LaneId | undefined =>
  LANE_IDS.find((l) => {
    const { current: run, feeder, next } = state.lanes[l];
    if (!run) return false;
    const key = actionKey(action);
    if (actionKey(run.action) === key) return true;
    if (!feeder) return false;
    const feeding = actionKey(run.action) === actionKey(feeder);
    return feeding ? next !== null && actionKey(next) === key : actionKey(feeder) === key;
  });

/** The lane a goal is worked in; the fire's by its own words, where its name in brackets read "your
 *  Gathering (the fire) lane" (session 147). */
export const inLane = (lane: LaneId) =>
  lane === 'gathering2' ? t('goals.inLane.fire') : t('goals.inLane', { lane: t(LANE_NAMES[lane]) });

/** The command that starts an action in the lane the kernel would choose for it. */
export const startCommand = (state: State, now: number, action: ActionRef, kind: LaneKind): Command => ({
  type: 'start',
  lane: laneFor(state, now, action, kind),
  action,
});

/** What a goal's work lacks for one go, if anything: an ingredient short of its count, or the key a standing
 *  stone keeps (session 315: a goal's Start was offered, and refused, with one copper bar of the sword's three, a
 *  cook's fish run out, or a stone's key not held). A fight takes nothing. */
export function lacking(state: State, action: ActionRef): string | null {
  const a = actionOf(action);
  if (!a) return null;
  const short =
    (a.takes ?? []).find((g) => countOf(state, g.item) < g.count) ?? a.needs?.find((n) => countOf(state, n.item) === 0);
  return short?.item ?? null;
}

const actionOf = (action: ActionRef) =>
  skillActions()
    .filter((k) => k.feature === action.feature)
    .flatMap((k) => k.actions)
    .find((x) => x.id === action.id);

/** "Needs silver eel", for a goal's work that lacks it. */
export const needsWords = (item: string) => t('goals.needsItem', { item: midSentence(t(`item.${item}`)) });

/** What a goal's row says in place of Start when its work cannot begin (session 315): what it lacks, or a full
 *  Storehouse with no room for what it makes (the engine's own check); null when Start would begin it. */
export function cannotStart(state: State, action: ActionRef): string | null {
  const short = lacking(state, action);
  if (short) return needsWords(short);
  const a = actionOf(action);
  return a &&
    noRoom(
      state,
      (a.gives ?? []).map((g) => g.item),
      a.takes ?? [],
    )
    ? t('goals.noRoom')
    : null;
}
