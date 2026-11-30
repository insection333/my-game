// Castle Clash on the Hearth's Next up (sessions 34, 167 and 223): the day's Call to arms while it waits, the
// legend's chamber of the week standing open, a
// castle ready to raise once the total level allows, and before that how far off it opens, so a newcomer
// learns of it in their first minutes (it opens at total level 30, about twenty minutes in).
import { fmt, t, UNITS, UNLOCKS } from '@idle-clash/content';
import { castleEngine, isOpen, OPENINGS, totalLevel } from '@idle-clash/features';
import type { State } from '@idle-clash/kernel';
import { ItemIcon } from '@idle-clash/ui';
import { navigate } from '../router.ts';
import { buildingName, unitName } from './castle/labels.ts';
import s from './pages.module.css';

/** What the Hearth says of Castle Clash: `first` leads Next up (something to do now), else it closes it. */
export function castleNote(state: State, now: number): { text: string; first: boolean; href?: string } | null {
  if (castleEngine.callAwaits(state, now)) return { text: t('castle.nudge'), first: true };
  // The legend's chamber of the week, open and untaken (session 223): a reason to come back each week.
  const legend = castleEngine.legendAwaits(state, now);
  if (legend)
    return {
      text: t('castle.legendNudge', {
        legend: castleEngine.legendName(castleEngine.legendOf(legend.season)),
        n: fmt.int(legend.n + 1),
      }),
      first: true,
    };
  // A level-up the purse pays now (session 313, the fun plan's promise): a hands-off lord's castle stood at one
  // rating all week, its growth behind menus nothing pointed to. An offer, so it closes Next up.
  const up = castleEngine.levelUpAwaits(state);
  if (up) {
    const troop = UNITS.some((u) => u.id === up.id);
    return {
      text: t(up.treasury ? 'castle.levelUpNudge.treasury' : 'castle.levelUpNudge', {
        name: troop ? unitName(up.id) : buildingName(up.id),
        gold: fmt.short(up.gold),
      }),
      first: false,
      href: troop ? '/castle/army' : '/castle/citadel',
    };
  }
  if (castleEngine.castleStanding(state)) return null;
  const level = totalLevel(state);
  if (castleEngine.castleOpen(level)) return { text: t('castle.raiseNudge'), first: true };
  const away = UNLOCKS.TOTAL_LEVEL - level;
  return {
    text:
      away === 1
        ? t('castle.opensNudgeOne', { level: fmt.int(UNLOCKS.TOTAL_LEVEL) })
        : t('castle.opensNudge', { level: fmt.int(UNLOCKS.TOTAL_LEVEL), away: fmt.int(away) }),
    first: false,
  };
}

export function CastleRow({ text, href = '/castle' }: { text: string; href?: string }) {
  return (
    <a
      href={href}
      data-ui="RowLink"
      data-castle-note
      className={s.row}
      onClick={(e) => (e.preventDefault(), navigate(href))}
    >
      <span className={s.rowHead}>
        <span className={s.rowName}>
          <ItemIcon name="castle-walls" size={24} />
          {t('menu.castle')}
        </span>
      </span>
      <span className={s.rowText}>{text}</span>
    </a>
  );
}

/** Once Castle Clash is open, the next system the player's total level opens (session 305), so the first days
 *  have something coming: "Bounties: opens at total level 80, 12 levels away". */
export function OpeningRow({ state }: { state: State }) {
  const level = totalLevel(state);
  if (!castleEngine.castleOpen(level)) return null;
  const next = OPENINGS.find((o) => !isOpen(state, o.id));
  if (!next) return null;
  const away = next.level - level;
  return (
    <div data-ui="Row" data-opening className={s.row}>
      <span className={s.rowHead}>
        <span className={s.rowName}>
          <ItemIcon name={next.icon} size={24} />
          {t(next.name)}
        </span>
      </span>
      <span className={s.rowText}>
        {away === 1
          ? t('opening.nextOne', { level: fmt.int(next.level) })
          : t('opening.next', { level: fmt.int(next.level), away: fmt.int(away) })}
      </span>
    </div>
  );
}
