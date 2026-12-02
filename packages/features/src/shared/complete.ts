// One completed skill action, the same way in every skill: a find may turn up, the action gives its
// items, XP arrives (more while the fire burns and for each Legendary mark), and levels and mastery
// steps are announced. Finds roll first, so the luck guarantee counts from the moment before this one.
import {
  fireXpPct,
  GREATER_FROM_TIER,
  LEGENDARY_CHANCE,
  LEGENDARY_MARK_PCT,
  LUCK_GUARANTEE_MS,
  LUCK_STEP,
  masteryStep,
  RARE_CHANCE,
  type Find,
  type Ladder,
} from '@idle-clash/content';
import {
  addXp,
  countOf,
  fireBurning,
  fireMinutes,
  give,
  take,
  xpOf,
  type ActionContext,
  type Rarity,
  type State,
} from '@idle-clash/kernel';
import { relicFindPct, relicXpPct } from './expeditions/relics.ts';
import { steadingSavePct, steadingXpPct, steadingYieldPct } from './steading.ts';
import { HITPOINTS, STYLE_SKILLS } from './combat/data.ts';
import { feastLift, mealAtHand } from './feast.ts';
import { charterPct, edictPct, mirrorOf } from './castle/mirror.ts';
import { announceKindling, pathBonus, pathOf } from './kindling.ts';
import { seasonFindPct, seasonXpPct, seasonXpTwist, seasonYieldPct } from './season.ts';
import { actionModifiers, perksAt, skillLevel, yieldOf } from './skill.ts';

export interface SkillDefinition {
  feature: string;
  skill: string;
  ladder: Ladder;
  finds: readonly Find[];
}

export interface CompletedAction {
  id: string;
  tier: number;
  xp: number;
  gives: readonly { item: string; count: number }[];
  /** What one completion uses up (Smithing's ores, bars and logs); checked before the action starts. */
  takes?: readonly { item: string; count: number }[];
  /** Rare and Legendary chances per action are multiplied by this (rich actions: 1.5). */
  findMultiple: number;
}

/** One source of a skill's XP lift, in percent: where it comes from, and for a relic, an edict, a Path or a
 *  season, which one (session 194: the skill's page names each). */
export interface XpPart {
  source: 'fire' | 'marks' | 'relic' | 'steading' | 'edict' | 'path' | 'season' | 'feast';
  pct: number;
  /** The edict, the Path, the season's twist or the feast at hand, by id. */
  id?: string;
}

/** Every lasting and passing gain on a skill's XP, by its source: the fire's heat while it burns, the
 *  skill's Legendary marks, its relic, the steading, the castle's edict, the skill's Path and the season.
 *  Only those that give something. */
export function xpParts(
  state: State,
  skill: string,
  finds: readonly Pick<Find, 'item' | 'rarity'>[],
  at: number,
  minutes = fireMinutes(state, at),
  burning = fireBurning(state, at),
): XpPart[] {
  const parts: XpPart[] = [
    { source: 'fire', pct: burning ? fireXpPct(minutes) : 0 },
    { source: 'marks', pct: LEGENDARY_MARK_PCT * marksIn(state, finds) },
    { source: 'relic', pct: relicXpPct(state, skill) },
    { source: 'steading', pct: steadingXpPct(state) },
    { source: 'edict', pct: edictPct(state, at, 'xp'), id: mirrorOf(state).edict ?? undefined },
    { source: 'path', pct: pathBonus(state, skill, 'xp'), id: pathOf(state, skill)?.id },
    { source: 'season', pct: seasonXpPct(skill, at), id: seasonXpTwist(skill, at)?.id },
    // A stew's feast at hand lifts the fighting skills' XP (session 245).
    {
      source: 'feast',
      pct: fighting(skill) ? feastLift(state, 'xp') : 0,
      id: fighting(skill) ? (mealAtHand(state) ?? undefined) : undefined,
    },
  ];
  return parts.filter((p) => p.pct > 0);
}

const fighting = (skill: string) => skill === HITPOINTS || (STYLE_SKILLS as readonly string[]).includes(skill);

/** Every gain on a skill's XP, as one percentage: the sum of its parts. The engine pays by it, and every "XP
 *  an hour" a page states counts it too (session 47), so the two agree. */
export function xpBonusPct(
  state: State,
  skill: string,
  finds: readonly Pick<Find, 'item' | 'rarity'>[],
  at: number,
  minutes = fireMinutes(state, at),
  burning = fireBurning(state, at),
): number {
  return xpParts(state, skill, finds, at, minutes, burning).reduce((n, p) => n + p.pct, 0);
}

/** Lasting marks in a skill: how many of its Legendary finds have ever been found. */
export const marksIn = (state: State, finds: readonly Pick<Find, 'item' | 'rarity'>[]): number =>
  finds.filter((f) => f.rarity === 'legendary' && Object.hasOwn(state.found, f.item)).length;

/** The rarity this completion finds, if any. Draws one roll, and a second only for Uncommon luck. */
function rollRarity(ctx: ActionContext, findMult: number): Rarity | null {
  const r = ctx.roll();
  if (r < LEGENDARY_CHANCE * findMult) return 'legendary';
  if (r < RARE_CHANCE * findMult) return 'rare';
  const luck = ctx.state.luck;
  luck.misses += 1;
  const certain = ctx.fireBurning && ctx.at - luck.lastMoment >= LUCK_GUARANTEE_MS;
  if (ctx.roll() < LUCK_STEP * luck.misses || certain) {
    luck.misses = 0;
    return 'uncommon';
  }
  return null;
}

export function rollFind(ctx: ActionContext, def: SkillDefinition, act: CompletedAction, findChancePct: number) {
  // A relic, the four-leaf charm, makes every find more likely.
  const rarity = rollRarity(ctx, act.findMultiple * (1 + (findChancePct + relicFindPct(ctx.state)) / 100));
  if (!rarity) return;
  const choices = def.finds.filter((f) => f.rarity === rarity && (!f.greater || act.tier >= GREATER_FROM_TIER));
  if (!choices.length) return;
  const find = choices.length > 1 && ctx.roll() < 0.5 ? choices[1] : choices[0];
  const first = !Object.hasOwn(ctx.state.found, find.item);
  give(ctx.state, find.item, 1);
  if (first) ctx.state.found[find.item] = ctx.at;
  ctx.emit({ type: 'find', at: ctx.at, skill: def.skill, item: find.item, rarity, first });
}

/** The first ingredient there is not enough of, or null when all are there. */
export function missingInput(state: State, takes: CompletedAction['takes']): string | null {
  return (takes ?? []).find((t) => countOf(state, t.item) < t.count)?.item ?? null;
}

/** Uses up the ingredients; with a saving perk, one roll may keep one unit of the largest. */
function takeInputs(ctx: ActionContext, takes: NonNullable<CompletedAction['takes']>, savePct: number): boolean {
  if (missingInput(ctx.state, takes)) return false;
  const largest = takes.reduce((a, b) => (b.count > a.count ? b : a));
  const saved = savePct > 0 && ctx.roll() < savePct / 100;
  for (const t of takes) take(ctx.state, t.item, t.count - (saved && t === largest ? 1 : 0));
  return true;
}

export function completeSkillAction(ctx: ActionContext, def: SkillDefinition, act: CompletedAction): void | false {
  const { state } = ctx;
  const m = actionModifiers(state, def.skill, def.ladder, def.feature, act.id);
  // Ingredients are checked before every repetition starts; should one have gone since, nothing is made.
  // The Workshop keeps an ingredient now and then; the Woodyard brings more of what gathering makes.
  const artisan = !!act.takes?.length;
  // The Charter of the Craft (session 249) keeps an ingredient now and then, as the Workshop does.
  if (artisan && !takeInputs(ctx, act.takes!, m.saveInput + steadingSavePct(state) + charterPct(state, 'craft')))
    return false;
  // A skill on the Path of Fortune finds more; on Bounty, makes more (past 99, see kindling.ts).
  rollFind(
    ctx,
    def,
    act,
    m.findChance + pathBonus(state, def.skill, 'finds') + edictPct(state, ctx.at, 'finds') + seasonFindPct(ctx.at),
  );

  for (const g of act.gives)
    give(
      state,
      g.item,
      yieldOf(g.count, extraYieldPct(state, def.skill, m.extraYield, artisan, g.count, ctx.at), () => ctx.roll()),
    );

  const before = skillLevel(state, def.skill);
  const bonusPct = xpBonusPct(state, def.skill, def.finds, ctx.at, ctx.fireMinutes, ctx.fireBurning);
  const xpBefore = xpOf(state, def.skill);
  addXp(state, def.skill, act.xp * (1 + bonusPct / 100));
  announceKindling(ctx, def.skill, xpBefore);
  const after = skillLevel(state, def.skill);
  for (let level = before + 1; level <= after; level++)
    ctx.emit({ type: 'levelUp', at: ctx.at, skill: def.skill, level });

  // The kernel counts this completion once the rules return; the step is judged with it included.
  const key = `${def.feature}:${act.id}`;
  const done = Object.hasOwn(state.mastery, key) ? state.mastery[key] : 0;
  // Judged against the step shown before it, at the gain before (session 325: a level bringing a rank of
  // practised hands lifts the step by itself, which was never said).
  const step = masteryStep(done + 1, perksAt(def.ladder, after).masteryGain);
  if (step > masteryStep(done, perksAt(def.ladder, before).masteryGain))
    ctx.emit({ type: 'masteryStep', at: ctx.at, action: { feature: def.feature, id: act.id }, step });
}

/** The chance, in percent, of more of an item than an action's base count (past 100, whole extra items):
 *  the perks', the Woodyard's and the season's for gathering, and the Path of Bounty's, whose percent is of the whole stack
 *  (two logs a chop come to 2.3 on +15%). The engine pays by it and the rows say it (session 70). */
export function extraYieldPct(
  state: State,
  skill: string,
  perks: number,
  artisan: boolean,
  count: number,
  at: number,
): number {
  // The Charter of the Land (session 249) beside the Woodyard.
  const gathered = artisan ? 0 : steadingYieldPct(state) + seasonYieldPct(skill, at) + charterPct(state, 'land');
  return perks + gathered + pathBonus(state, skill, 'items') * count;
}
