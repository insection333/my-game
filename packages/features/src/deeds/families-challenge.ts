// A boss's challenge (session 307): each boss beaten at challenge 5 and at 10, and all six at 10, which opens the
// title the Peerless. A boss at 10 has three and a half times its health and twice its hits.
import { fmt, t } from '@idle-clash/content';
import { BOSSES } from '../shared/expeditions/data.ts';
import { deed, lower, type Deed, type Steps } from './content.ts';

const LEVELS: Steps = [
  [5, 'hard'],
  [10, 'elite'],
];

export function challengeDeeds(): Deed[] {
  const each = BOSSES.flatMap((b) =>
    LEVELS.map(([level, tier]) =>
      deed({
        id: `challenge-${b.id}-${level}`,
        family: 'challenge',
        row: b.id,
        tier,
        target: level,
        words: { boss: t(`boss.${b.id}`), bossLower: lower(t(`boss.${b.id}`)), level: fmt.int(level) },
        mark: fmt.int(level),
        icon: b.id,
        measure: (r) => r.bossChallenge(b.id),
      }),
    ),
  );
  const all = deed({
    id: 'challenge-all',
    family: 'challengeAll',
    tier: 'master',
    target: BOSSES.length,
    words: { count: fmt.int(BOSSES.length), level: fmt.int(LEVELS.at(-1)![0]) },
    mark: fmt.int(BOSSES.length),
    measure: (r) => BOSSES.filter((b) => r.bossChallenge(b.id) >= LEVELS.at(-1)![0]).length,
  });
  return [...each, all];
}
