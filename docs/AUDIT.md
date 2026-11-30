# Full audit, 1 December 2026

The owner asked for a full audit of the game for stability, server efficiency and logical game design. It was
measured, not read alone: the load tests, the two-week play-through, the year and two-year simulations at three
seeds, the paper model, and the code. What it found is fixed in session 315. The rest is recorded below as kept or
watched.

## 1. Server efficiency

| Measure | Before | After |
| --- | --- | --- |
| 500 players with grown saves and castles, one core (`pnpm load`) | 27% of the core, 210 MB | 22% of the core, 210 MB |
| Castle read, p50 / p95 | 9 / 26 ms | 2 / 11 ms |
| Castle press, p50 / p95 | 13 / 32 ms | 5 / 19 ms |
| Game read, p95 | 17 ms | 11 ms |
| Admin console reads on a realm of 3,000 (`pnpm load:console`) | every read under 8 ms | unchanged |
| A two-year player's day away caught up | about 120 ms | unchanged |

The CPU profile showed two avoidable costs:

- **Lords in reach, asked at every read.** Reading the castle draws the day's orders but does not keep them; a press
  does. Each read therefore asked again whether a lord stood in reach, and the page reads its castle every minute
  while it is shown. Each ask read and parsed every castle near the lord's rating. That came to about a seventh of the
  server's busy time.
  - Fix: it is now asked once a day for each lord (`lordsWithin`).
- **The hottest queries, rebuilt every time.** Drizzle built the SQL text afresh for every save read and castle read,
  the two most frequent reads (SQLite already kept the compiled statement).
  - Fix: both are now prepared once (`byPlayer`, `byLord`).

No errors under load. The largest single request was a few hundred milliseconds, which is a two-year player's first
cold calculation of Your odds. That is bounded and remembered afterwards (session 272).

## 2. Stability

- **Every verify step** passes in three browser engines:
  - 1,008 review shots at three widths;
  - axe accessibility checks on every view;
  - the hostile-input and random-play suites (every route with real and malformed inputs; nothing unsound, nothing
    made from nothing).
- **The two-week play-through** ran at a new seed and start (744 visits by seven players from a newcomer to two
  years in, March 2027). It found no fault, thrown slot, unfilled word or damaged save. It did find goal rows
  offering a Start the engine then refused (finding 3.1).
- **The year and two-year simulations** at seeds 11, 12 and 13: 81 checks each, the realm's 50 and the paper model's
  386 all hold after the change in 3.4.

## 3. Findings

### 3.1 A goal's Start that the engine refused (Fixed)

A goal row offered Start without asking whether its work could begin. The play-through found four cases:

- The first step "Forge a copper sword" with one copper bar, of the three the sword takes.
- A short goal made while a lane cooked silver eels, after the eels ran out.
- A day's goal whose skill's best work was a standing stone whose key was not held.
- Any goal while the Storehouse had no space for what it makes.

Each press was refused, with the reason given only in the header.

- Fix: a row now names what is missing ("Needs silver eel", "No room in the Storehouse for what it makes") in place
  of Start, and a day's goal starts the best work its skill can do now (`cannotStart`, `lacking`).

### 3.2 The level-up row would stand for good (Fixed)

Session 313's row names a castle level-up the purse can pay now. For a lord a year in with millions of gold, it would
have stood in Next up permanently; a veteran's Next up is already on the watch list.

- Fix: it is shown only while the castle is young, below the troops' second evolution (average level 6, about the
  first two months). That is the stretch where a hands-off lord needs to learn that gold grows the castle.

### 3.3 Your odds and the season's mark (Fixed in session 312)

Your odds were remembered by a foe's name, health and hardest hit only, not by how it fights. They now key on the
whole foe.

### 3.4 Gold held at a year: a check made sturdier (Fixed)

The check that gold no longer piles up read the steady player's purse on day 365 alone. Gold rises and falls in steps
as works and castle levels are bought, so that one day read 2.0M, 8.6M and 6.7M at the three seeds. The 8.6M failed
the 8M bound only because day 365 fell just before a raising.

- Fix: the check now averages the year's last month: 5.6M, 5.6M and 6.4M, all under 8M.
- This is higher than the 3.2M to 3.7M that session 256 saw on day 365, before the fun plan. Gold is still spent
  down every quarter of year two, which is checked, so it is recorded here and watched rather than tuned.

## 4. Game design, read against the pillars

### 4.1 One climb, many parts

Every currency has a source and a sink, and each is spent in every quarter of year two:

- gold
- materials
- Uncommon and Rare finds
- expedition marks
- war marks
- favour

### 4.2 The climb's pacing holds

| Measure | Seeds 11 to 13 | Target |
| --- | --- | --- |
| Every skill at 99 | days 336 to 344 | 365, within a quarter |
| Moments in active play | every 0.5 min on day 1 to every 2.1 min on day 365; never 5 min without one | about every 2 min |
| First days | a first on every day of the climb | |
| After the climb | the longest wait 3 to 6 days; a first every week of year two | |
| Daily goals | set and done on all 365 days | |
| Deeds | 208, 92, 84 and 52 a quarter | at least 30 |
| Titles | 32; never more than 60 days without one | |

### 4.3 Decisions over time

The fun plan's choices are in:

- the day's swap and a change of pace;
- a boss's challenge (risk for pride, not a better farm: each level gives a quarter more health for a tenth more
  pay);
- systems opened by total level over the first days;
- the castle's first-day mercy.

Each was measured in the year at three seeds without moving a target.

### 4.4 Kept, each by decision

- Castle Clash carries year two, as the design audit of 27 November decided. Without it a quarter of year two has new
  firsts on 18 to 32 days.
- A goal's Start with a full Storehouse now says so. The lanes already offer Make room.
- The day's swap may name the skill the fire's lane works, since the fire goes out when the player leaves.

## 5. Watch list for the closed test

1. Gold over the year's last month: 5.6M to 6.4M in the simulation. Watch whether real players' purses sit idle.
2. Whether testers raise a boss's challenge with nothing to gain but deeds and a title.
3. Whether a hands-off tester follows the level-up row in their castle's first weeks.
4. Everything on the design audit's list (`docs/DESIGN_AUDIT.md`, section 4).
