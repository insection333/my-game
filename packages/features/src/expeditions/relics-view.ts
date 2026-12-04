// How relics read: the marks held, and each relic with its rank, what it gives now, and its next rank's
// price. The bosses' finds, as the collection log's group of its own.
import { fmt, midSentence, t } from '@idle-clash/content';
import type { State } from '@idle-clash/kernel';
import { BOSSES } from '../shared/expeditions/data.ts';
import { deepRelicRows, deepRelicWords, type DeepRelicRow } from './deep-relics.ts';
import { HITPOINTS } from '../shared/combat/data.ts';
import { DEEP } from '../shared/expeditions/deep.ts';
import { skillLevel } from '../shared/skill.ts';
import { RELIC_COSTS, rankOf, relics, type RelicEffect } from '../shared/expeditions/relics.ts';
import { expeditionsOf } from '../shared/expeditions/state.ts';
import type { CollectionGroup } from '../shared/skill-slots.ts';
import { tradeView, type TradeView } from './trade.ts';

export interface RelicRow {
  id: string;
  name: string;
  /** "Rank 2 of 5" */
  rank: string;
  /** What it gives at its rank now ("+2% Woodcutting XP"), or what each rank gives while it has none ("+1%
   *  Woodcutting XP a rank": session 85, where the first rank's gift read as though already given). */
  effect: string;
  /** What its next rank costs ("Next rank: 50 marks"), or null at its last rank. */
  raise: string | null;
  affordable: boolean;
}
export interface RelicsView {
  marks: string;
  relics: RelicRow[];
  /** The quartermaster, once every relic is raised (session 191). */
  trade: TradeView | null;
  /** The Deep's relics, from Hitpoints 99 (session 215). */
  deep: DeepRelicRow[] | null;
}

function effectText(e: RelicEffect, n: number): string {
  switch (e.kind) {
    case 'xp':
      return t('relic.effect.xp', { pct: fmt.pct(e.pct * n), skill: t(`skill.${e.skill}`) });
    case 'foodHeal':
      return t('relic.effect.foodHeal', { pct: fmt.pct(e.pct * n) });
    case 'finds':
      return t('relic.effect.finds', { pct: fmt.pct(e.pct * n) });
    case 'slots':
      return t('relic.effect.slots', { slots: fmt.int(e.amount * n) });
  }
}

/** A relic raised, said for its moment (session 98): the rank reached, or fully raised, and what it now gives. */
export function relicRaisedWords(relic: string, rank: number): { title: string; body: string; top: boolean } | null {
  const r = relics().find((x) => x.id === relic);
  // The Deep's relics have no last rank (session 215).
  if (!r) return deepRelicWords(relic, rank);
  const name = t(`relic.${r.id}`);
  const top = rank >= r.ranks;
  return {
    title: top
      ? t('relic.raisedTop', { relic: name })
      : t('relic.raised', { relic: name, rank: fmt.int(rank), ranks: fmt.int(r.ranks) }),
    body: t('relic.now', { gives: effectText(r.effect, rank) }),
    top,
  };
}

export function relicsView(state: State): RelicsView {
  const marks = expeditionsOf(state).marks;
  return {
    marks: marks === 1 ? t('expedition.marksOne') : t('expedition.marks', { marks: fmt.int(marks) }),
    relics: relics().map((r) => {
      const rank = rankOf(state, r.id);
      const cost = rank < r.ranks ? RELIC_COSTS[rank] : null;
      return {
        id: r.id,
        name: t(`relic.${r.id}`),
        rank: t('relic.rank', { rank: fmt.int(rank), ranks: fmt.int(r.ranks) }),
        effect: rank ? effectText(r.effect, rank) : t('relic.perRank', { effect: effectText(r.effect, 1) }),
        raise: cost === null ? null : t('relic.next', { marks: fmt.int(cost) }),
        affordable: cost !== null && marks >= cost,
      };
    }),
    trade: tradeView(state),
    deep: skillLevel(state, HITPOINTS) >= DEEP.OPENS ? deepRelicRows(state) : null,
  };
}

/** The bosses' finds, found or silhouetted, as one group of the collection log. */
export function bossLog(state: State, now: number): CollectionGroup {
  const finds = BOSSES.flatMap((b) =>
    (['rare', 'legendary'] as const).map((rarity) => {
      const item = b.finds[rarity];
      const at = Object.hasOwn(state.found, item) ? state.found[item] : null;
      return {
        item,
        name: t(`item.${item}`),
        rarity: t(`rarity.${rarity}`),
        rarityId: rarity,
        found: at !== null,
        note:
          at !== null
            ? t('find.foundOn', { date: fmt.day(at, now) })
            : t('boss.findHint', { boss: midSentence(t(`boss.${b.id}`)) }),
      };
    }),
  );
  return {
    skill: 'expeditions',
    name: t('boss.log'),
    progress: t('collection.progress', {
      found: fmt.int(finds.filter((f) => f.found).length),
      total: fmt.int(finds.length),
    }),
    finds,
  };
}
