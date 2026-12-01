// What a feature supplies for each of its actions. Session 3's defineFeature gathers these into the
// registry the engine is created with.
import type { GameEvent } from './events.ts';
import type { ActionRef, LaneId, LaneKind, State, StopReason } from './schema.ts';

export interface ActionContext {
  /** The state being advanced. Rules change it in place, through the helpers in state.ts. */
  readonly state: State;
  /** When this happens. */
  readonly at: number;
  /** When this repetition started: `at` itself in `check` and `duration`, earlier in `complete`. */
  readonly startedAt: number;
  readonly lane: LaneId;
  /** Whether the fire is burning at this moment. */
  readonly fireBurning: boolean;
  /** How long it has burned without going out, in minutes (0 when out): its heat. */
  readonly fireMinutes: number;
  /** The lane's next random number in [0, 1). */
  roll(): number;
  /** For rules marked `seeded`: a number fixed for this repetition, the same in `duration` and
   *  `complete`, so a repetition decided at its start (a whole fight) plays out the same at its end. */
  readonly seed?: number;
  emit(event: GameEvent): void;
}

export interface ActionRules {
  lane: LaneKind;
  /** Draw one seed as each repetition starts and pass it to `duration` and `complete`. */
  seeded?: boolean;
  /** Why the action cannot start (or repeat) right now, or null if it can. Must not change state. */
  check(ctx: ActionContext, action: ActionRef): StopReason | null;
  /** The items one repetition gives, where a lane may turn back to it for them (session 318: a lane making bars
   *  for the staff it then forges turns back to smelting when the staff is out of bars, not out of logs). */
  makes?: readonly string[];
  /** How long one repetition takes, in milliseconds. May roll; must not change state otherwise. */
  duration(ctx: ActionContext, action: ActionRef): number;
  /** One repetition finished: take inputs, give outputs, add XP, emit events. */
  /** Returns false when nothing could be made (an ingredient went since it started): no mastery. */
  complete(ctx: ActionContext, action: ActionRef): void | false;
}

/** Finds the rules for an action, or undefined if no feature (or no switched-on feature) has it. */
export type ActionRegistry = (action: ActionRef) => ActionRules | undefined;

export function registryOf(features: Record<string, Record<string, ActionRules>>): ActionRegistry {
  return (a) =>
    Object.hasOwn(features, a.feature) && Object.hasOwn(features[a.feature], a.id)
      ? features[a.feature][a.id]
      : undefined;
}
