// One target on the War (session 38; its own file since session 167, a card since 170): a stronghold or a
// lord, with its chance (in the formation set against it, where it is known, counting the spies' work on
// it), what it pays, how it stands today, and its button; a lord not yet scouted offers Scout. A stronghold's and a
// lord's foot opens their sheet: the spies, and for a lord the full plan.
import { dayTurns, SPY_MISSIONS, fmt, t } from '@idle-clash/content';
import { castleEngine as E } from '@idle-clash/features';
import { Button, Pill } from '@idle-clash/ui';
import { navigate } from '../../router.ts';
import { Fought } from './Fought.tsx';
import { opsLines } from './FoeSpies.tsx';
import { FoeCard } from './FoeCard.tsx';
import { allAt, fieldFor, hostOf, targetLevel } from './hosts.ts';
import { HealButton, woundedWords } from './Fortress.tsx';
import { garrisonWords } from './labels.ts';
import { when } from './Reports.tsx';
import { castleRun, fight } from './store.ts';
import { affords, hasAp, useSyncedCastle } from './synced.ts';
import {
  defenceOf,
  heldByWounds,
  outOfReach,
  paysLine,
  pct,
  sheetOf,
  spiesWouldTip,
  standingOf,
  type Target,
} from './targets.ts';

/** One target: a stronghold or a lord, with its chance (in the formation set against it, where it is
 *  known), what it pays, how it stands today, and its button; a lord not yet scouted offers Scout. */
export function TargetRow({ target }: { target: Target }) {
  const { castle, view, now, purse, busy } = useSyncedCastle();
  if (!castle) return null;
  const logs = view?.logs ?? [];
  const standing = standingOf(castle, target, now);
  const done = standing && standing.kind !== 'once';
  const def = defenceOf(castle, target, logs, now);
  const best = def ? E.bestOffense(castle, def, now) : null;
  const chance = best ? E.winChance(best.r) : null;
  const beyond = outOfReach(target, chance);
  const costs = target.merc
    ? E.mercenaryCosts(castle, target.merc, now)
    : E.siegeCosts(castle, E.brRatio(castle, { rating: target.rating }), now);
  const scout = SPY_MISSIONS.find((m) => m.id === 'scout')!;
  const scoutCost = E.spyCosts(castle, { ...castle, userId: target.id, rating: target.rating }, scout, now);
  const shares = best ? ([...best.shares] as [number, number, number]) : undefined;
  const field = fieldFor(castle, shares ?? castle.offense, def, targetLevel(target), target.id);
  const attack = () =>
    void fight(target.id, { type: 'siege', target: target.id, ...(shares ? { shares } : {}) }, field);
  const taken = Math.max(0, ...E.pairOf(castle, target.id, now).sieges);
  const fallen = standing?.kind === 'fallen';
  // Held back by the wounds alone (session 308): Heal stands where Siege would, one press back into reach.
  const wounded = !fallen && def !== null && beyond && heldByWounds(castle, def, now);
  const odds = fallen
    ? t('castle.target.fellAt', { when: when(taken, now), back: dayTurns(now) })
    : chance === null
      ? t('castle.target.unscouted')
      : beyond
        ? def && heldByWounds(castle, def, now)
          ? woundedWords(castle)
          : t('castle.target.beyond')
        : target.merc
          ? t('castle.target.chance', { pct: pct(chance) })
          : t('castle.target.chanceAbout', { pct: pct(chance) });
  return (
    <FoeCard
      crest={target.id}
      name={target.name}
      fallen={fallen}
      status={
        <>
          <Pill tone={target.merc ? undefined : 'woad'}>
            {t('castle.target.rating', { rating: fmt.int(target.rating) })}
          </Pill>
          {target.struck !== null && (
            <Pill tone="ember">{t('castle.target.struckAt', { when: when(target.struck, now) })}</Pill>
          )}
          {done && <Pill tone={fallen ? 'moss' : undefined}>{standing.text}</Pill>}
        </>
      }
      host={def && !fallen ? hostOf(def.shares, allAt(targetLevel(target))) : null}
      chance={fallen || beyond ? null : chance}
      odds={odds}
      facts={
        fallen
          ? []
          : [
              ...(target.merc ? [garrisonWords(target.merc.garrison, target.merc.trap)] : []),
              // The spies' work on a stronghold, each until when (session 167).
              ...(target.merc ? opsLines(castle, target.id, now) : []),
              ...(spiesWouldTip(target, chance) ? [t('castle.target.spies')] : []),
              paysLine(castle, target, view?.warChest ?? 0, logs, now),
              ...(standing?.kind === 'once' ? [standing.text] : []),
            ]
      }
      fought={<Fought battle={target.id} />}
      quiet={
        done ? undefined : (
          <Button variant="quiet" onClick={() => navigate(sheetOf(target.id))}>
            {/* A stronghold's sheet holds its spies (session 167); a lord's, the full plan and spies. */}
            {t(target.merc ? 'castle.target.spies.open' : 'castle.target.open')}
          </Button>
        )
      }
      attack={
        done ? undefined : !target.merc && chance === null ? (
          <Button
            disabled={busy || !hasAp(castle, scoutCost.ap) || !affords(castle, purse, scoutCost.gold)}
            onClick={() => void castleRun({ type: 'spy', target: target.id, mission: 'scout' })}
          >
            {t('castle.scoutFor', { gold: fmt.short(scoutCost.gold), ap: fmt.int(scoutCost.ap) })}
          </Button>
        ) : wounded ? (
          <HealButton at={target.id} />
        ) : (
          <Button
            disabled={busy || beyond || !hasAp(castle, costs.ap) || !affords(castle, purse, costs.gold)}
            onClick={attack}
          >
            {t(target.struck !== null ? 'castle.strikeBackFor' : 'castle.siege', {
              gold: fmt.short(costs.gold),
              ap: fmt.int(costs.ap),
            })}
          </Button>
        )
      }
    />
  );
}
