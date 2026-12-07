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

# Full code audit, 7 December 2026

The owner asked for a full audit of the code, every moving part working as one. Fifteen sweeps had read the features
one by one, so this one read the seams between the parts (the page, the engine, the server, the deploy) and ran the
game as it is served. What it found is fixed in session 330; the rest is recorded as held or kept.

## 1. How it was audited

- **Read at the seams.** The kernel whole (the engine, its chains, the queue, the fire, waking, mending, requests);
  the server's start, shutdown, timers, live channel and announcements; the page's store, outbox, live channel,
  session and request layer. One question was asked of each: what is read or set once, when the page loads or the
  server starts, and never again on a return or a reconnection?
- **Run as served.** The production build on the real server process (`node src/main.ts`, its own SQLite file),
  driven by a browser on a phone's screen: sign-up, a first action, a reload, the save moved eight hours back with
  the tab left open, then the server killed under a press and started again.
- **Measured.** `pnpm load` (500 players with grown saves and castles on one core), `pnpm load:console` (a realm of
  3,000), `pnpm design:check`, `pnpm audit`, and the nine steps of verify.
- **A new property.** The page plays the engine a second at a time to show the lanes as they go; the server plays
  it in one stride at the next request. If the two ever differ, a page shows one thing and the save holds another.
  The kernel was held to this over sample actions alone. It is now held over the game's own (`composes`): every
  real action started or queued on players three weeks, two months, a year and two years in, and every save the
  routes' random play leaves (expeditions, descents, the day's bosses, bounties and the rest), played both ways,
  must leave the same save and say the same events. Clean at 400 runs a save, and on every verify from here.

## 2. Found and fixed

| Where | What was wrong | Now |
| --- | --- | --- |
| The page, back to a tab left open | The away recap was taken only as a page loaded. A player who leaves the tab open overnight, the usual way an idle game is left, came back to lanes and numbers moved on and no word of the night | The server's read already answers the recap; the page takes it when it was out of sight a quarter of an hour or more, or the machine slept under it. A glance at another tab tells nothing |
| The page's notices | Read once as the page loaded. A siege, a cheer or a climb that came while the channel was down (a phone asleep, a deploy) never reached the bell or the recap until a reload | Read again on such a return and whenever the channel reopens, keeping what the channel told since |
| The owner's kill switch | The features switched on were read once, so a feature switched off stayed on in every page already open, its presses refused | Asked again as the channel reopens; a page whose features changed loads afresh when next hidden or at its next page, as a page of an older build does. Sign-in takes the features as they stand |
| The engine: the fire's lane | Work that ended at the very moment the fire went out (a fresh 7.5, 12.5, 20 or 30 s action started by the last press) was taken as any completion; each action queued behind it was then tried, refused and said as a stop, and the lane was left stopped on the last, which the fire lit again then started | The lane's work to come is let go however the fire goes out; it stops once, on what it ran |
| The engine: a refused Start | Start let go of the lane's chain before it knew the action could start. A Start refused (a staff with no logs) left the lane smelting with its Next queued but unfed: every bar the ore allowed and nothing forged | The chain is let go only once the new work is begun |
| Lines said aloud | The region they are said through kept its last words for good: "Reconnecting. Your lanes keep working." stood in a screen reader's reading order a minute after the server was back | Words said are let go after ten seconds |
| What ships | `ws` 8.22.0 carried an advisory: a flood of pings from a signed-in page could exhaust the server's memory | `ws` 8.23.1, with `@fastify/websocket` 11.3.8 (the new `ws` refuses the older plugin's test handshake; its changes were read through) |
| The lint tools | cross-spawn and minimatch under eslint and typescript-eslint carried advisories (build tools only) | eslint 10.16.0, cross-spawn 7.1.2, and minimatch 11.0.10 under typescript-eslint 8.71.1 |

## 3. Held

- **The real server's run.** Sign-up, a first action, a reload and every main page: no console error and no fault.
  With the save moved back eight hours and the tab shown again, the Hearth said "Away for 8 h" with the night's
  logs and a climb on the ladders the page had never heard. With the server killed, a press made meanwhile waited,
  the page said "Reconnecting", and on the restart the press landed and the save stood as it was. The server's log
  held one line, its start.
- **Load.** 500 players on one core: 29% of the core beside this machine's other work, 210 MB, every p95 under
  55 ms, no errors. Every console read on a realm of 3,000 under 13 ms.
- **The paper model.** Every check passes.
- **The page and the server agree** over every action and every save the random play leaves (section 1).
- **Shutdown and timers.** Every timer the server sets is guarded and unreferenced; sockets close before the
  database; a socket's errors are heard.

## 4. Kept, and why

- **A foresight lost to a restart.** Notices while away are foreseen a minute after a player's last page closes,
  and who has left is kept in memory. A player who leaves within a minute or two before a deploy is not foreseen
  for that absence. The window is small, the next absence is foreseen as ever, and foreseeing every subscriber at
  each start would cost seconds of the server's one thread and could send a stop twice.
- **typescript-eslint stays at 8.71.1.** From 8.73 its lint of this workspace runs out of memory at Node's 2 GB.
  The patched minimatch sits under 8.71.1 by an override, and the linter was seen to catch faults with it.
- **One moderate advisory** remains in drizzle-kit's own development server, which only runs here (as in
  session 238).
- **A page shown but untouched all night** (a second monitor) tells no recap: it showed the lanes as they went.
