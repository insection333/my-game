// What deeds measure, read from the save once per look: levels, work done, mastery, foes defeated,
// finds, gear worn, the fire, gold and the Storehouse. Each reading is worked out at most once per
// Reader, so checking every deed costs about as much as checking one family.
import { countOf, LANE_IDS, type State } from '@idle-clash/kernel';
import { allFinds, itemOf, skillActions } from '../shared/catalog.ts';
import { doneCount } from '../shared/given.ts';
import { FOES } from '../shared/combat/data.ts';
import { wornIn } from '../shared/combat/state.ts';
import { masteryOf, skillLevel } from '../shared/skill.ts';
import { allSkills } from '../shared/standing.ts';
import { capacity, slotsUsed } from '../shared/storehouse.ts';
import { BOSSES, TWISTS } from '../shared/expeditions/data.ts';
import { rankOf, relics } from '../shared/expeditions/relics.ts';
import { expeditionsOf } from '../shared/expeditions/state.ts';
import { kindlings } from '../shared/kindling.ts';
import { PENNANT, STAGES, stageOf, WORKS } from '../shared/steading.ts';
import { castleStanding, type CastleStanding } from '../shared/castle/mirror.ts';
import { bestInTwist, pairingsPlayed, seasonsPlayed } from '../shared/season-state.ts';
import { weeksKept } from '../shared/weeks.ts';
import { favourOf } from '../shared/pedlar.ts';
import { realmWorkOf } from '../shared/realm-work.ts';
import { bountyOf } from '../shared/bounty.ts';
import { companionById, companionFound, COMPANIONS } from '../shared/companions.ts';
import { SEASON_PLAYED } from './content.ts';

const GEAR = ['helm', 'body', 'legs', 'weapon'] as const;

export class Reader {
  private memo = new Map<string, number>();
  readonly state: State;
  readonly now: number;
  constructor(state: State, now: number) {
    this.state = state;
    this.now = now;
  }

  private once(key: string, read: () => number): number {
    let n = this.memo.get(key);
    if (n === undefined) {
      n = read();
      this.memo.set(key, n);
    }
    return n;
  }

  /** The times an action was done, not the completions a Rare find gave it (session 324: three torn banners
   *  slew 1,500 orc raiders for the deeds, the career and a region overcome). */
  private done = (key: string) => doneCount(this.state, key);

  level = (skill: string) => this.once(`level:${skill}`, () => skillLevel(this.state, skill));
  /** A companion joined (1) or not (0), and how many have (session 179). */
  companion = (id: string) =>
    this.once(`companion:${id}`, () => {
      const c = companionById(id);
      return c && companionFound(this.state, c) ? 1 : 0;
    });
  companions = () => this.once('companions', () => COMPANIONS.reduce((n, c) => n + this.companion(c.id), 0));
  /** Kindlings past 99 in a skill, and across every skill. */
  kindlings = (skill: string) => this.once(`kindlings:${skill}`, () => kindlings(this.state, skill));
  allKindlings = () => this.once('kindlings', () => allSkills().reduce((n, s) => n + this.kindlings(s), 0));
  /** A work's stage in the steading, and how many works are fully raised. */
  stage = (work: string) => this.once(`stage:${work}`, () => stageOf(this.state, work));
  worksRaised = () => this.once('worksRaised', () => WORKS.filter((w) => this.stage(w.id) >= PENNANT).length);
  worksAtHeight = () => this.once('worksAtHeight', () => WORKS.filter((w) => this.stage(w.id) >= STAGES).length);
  /** Castle Clash: 1 once a castle is raised, and its standing (0 before). */
  castleRaised = () => this.once('castleRaised', () => (castleStanding(this.state) ? 1 : 0));
  castle = (part: Exclude<keyof CastleStanding, 'called' | 'legend' | 'levelUp'>) =>
    this.once(`castle:${part}`, () => castleStanding(this.state)?.[part] ?? 0);
  total = () => this.once('total', () => allSkills().reduce((n, s) => n + this.level(s), 0));
  /** The lowest level among every skill; with `even`, that level only when every skill shares it. */
  lowest = () => this.once('lowest', () => Math.min(...allSkills().map((s) => this.level(s))));
  even = () => this.once('even', () => (allSkills().every((s) => this.level(s) === this.lowest()) ? this.lowest() : 0));

  /** Repetitions of a skill's actions, all told. */
  work = (skill: string) =>
    this.once(`work:${skill}`, () => {
      const s = skillActions().find((x) => x.skill === skill);
      return s ? s.actions.reduce((n, a) => n + this.done(`${s.feature}:${a.id}`), 0) : 0;
    });

  /** The best mastery step on any of a skill's actions ('combat': on any foe). */
  mastery = (row: string) =>
    this.once(`mastery:${row}`, () => {
      const s = skillActions().find((x) => x.skill === row);
      const keys =
        row === 'combat' ? FOES.map((f) => `combat:${f.id}`) : (s?.actions.map((a) => `${s.feature}:${a.id}`) ?? []);
      return Math.max(0, ...keys.map((k) => masteryOf(this.state, k)));
    });

  /** How many actions have reached a mastery step. */
  mastered = (step: number) =>
    this.once(
      `mastered:${step}`,
      () => Object.keys(this.state.mastery).filter((k) => masteryOf(this.state, k) >= step).length,
    );

  defeats = (foe: string) => this.done(`combat:${foe}`);
  allDefeats = () => this.once('defeats', () => FOES.reduce((n, f) => n + this.defeats(f.id), 0));
  /** How many of a region's foes have been beaten at least once. */
  beaten = (foes: readonly string[]) => foes.filter((f) => this.defeats(f) > 0).length;

  found = (item: string) => (Object.hasOwn(this.state.found, item) ? 1 : 0);
  logged = () => this.once('logged', () => allFinds().filter((f) => this.found(f.item)).length);
  loggedIn = (skill: string) =>
    this.once(`logged:${skill}`, () => allFinds().filter((f) => f.skill === skill && this.found(f.item)).length);

  /** The lowest tier worn across helm, body, legs and weapon (0 while a slot is empty). */
  gearTier = () =>
    this.once('gear', () =>
      Math.min(
        ...GEAR.map((slot) => {
          const id = wornIn(this.state, slot);
          return id ? (itemOf(id)?.gear?.tier ?? 0) : 0;
        }),
      ),
    );

  /** Minutes the fire has burned without going out, as of now (0 when it is out). */
  fireMinutes = () =>
    this.now < this.state.fireUntil ? Math.max(0, this.now - (this.state.fireSince ?? this.now)) / 60_000 : 0;

  gold = () => countOf(this.state, 'gold');
  capacity = () => capacity(this.state);
  /** The most of any one item held (gold aside). */
  hoard = () =>
    this.once('hoard', () =>
      Math.max(0, ...Object.entries(this.state.items).flatMap(([id, n]) => (id === 'gold' ? [] : [n]))),
    );
  storeFull = () => (slotsUsed(this.state) >= capacity(this.state) ? 1 : 0);
  lanesBusy = () => LANE_IDS.filter((l) => this.state.lanes[l].current !== null).length;

  // Expeditions and bosses.
  private exp = () => expeditionsOf(this.state);
  /** Bounties done, and elite ones (session 175). */
  bounties = () => bountyOf(this.state).done;
  eliteBounties = () => bountyOf(this.state).elites;
  /** Weeks the realm's boss fell with this player's strike, the share taken (session 174). */
  realmFallen = () => this.exp().realm?.fallen ?? 0;
  /** The deepest depth reached in the Deep (session 215). */
  deepest = () => this.exp().deep?.deepest ?? 0;
  /** The pedlar's favour (session 217). */
  favour = () => favourOf(this.state);
  /** The realm's works finished with this player's part (session 218), as the server last said. */
  realmWorks = () => realmWorkOf(this.state)?.finished ?? 0;
  /** The highest challenge level each boss is beaten at (session 307). */
  bossChallenge = (boss: string) => {
    const c = this.exp().challenged;
    return c && Object.hasOwn(c, boss) ? c[boss] : 0;
  };
  bossWins = (boss: string) => (Object.hasOwn(this.exp().wins, boss) ? this.exp().wins[boss] : 0);
  /** Runs of a length brought home with the boss beaten. */
  runsOf = (hours: number) => {
    const runs = this.exp().runs;
    return Object.hasOwn(runs, String(hours)) ? runs[String(hours)] : 0;
  };
  runs = () => Object.values(this.exp().runs).reduce((a, b) => a + b, 0);
  twistsMet = () => this.exp().twists.filter((id) => TWISTS.some((x) => x.id === id)).length;
  trophies = () =>
    BOSSES.filter((b) => this.found(b.finds.rare)).length + BOSSES.filter((b) => this.found(b.finds.legendary)).length;
  /** Ranks bought across every relic, and how many relics are at their last rank. */
  relicRanks = () => relics().reduce((n, r) => n + rankOf(this.state, r.id), 0);
  relicsFull = () => relics().filter((r) => rankOf(this.state, r.id) >= r.ranks).length;

  // Seasons (session 166): the most goals in one season of a twist, and the seasons played.
  seasonBest = (twist: string) => this.once(`season:${twist}`, () => bestInTwist(this.state, twist));
  seasonsPlayed = () => this.once('seasons', () => seasonsPlayed(this.state, SEASON_PLAYED));
  pairingsPlayed = () => this.once('pairings', () => pairingsPlayed(this.state, SEASON_PLAYED));
  // The weeks' contracts kept (session 172).
  weeksKept = () => weeksKept(this.state);
}
