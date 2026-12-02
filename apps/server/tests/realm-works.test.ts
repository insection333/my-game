// The realm's work of the season on the server (session 218): gifts counted from the saves' own events; the
// work asks a share for each player who gave the season before (the least for a realm of one); each stage is
// told to everyone who gave; finished, it is a work raised with each giver's part, thanked by name; a gift to a
// finished work counts for nothing more, and a deleted account's gifts go.
import { REALM_WORK, realmWorkIn, seasonAt } from '@idle-clash/features';
import type { GameEvent } from '@idle-clash/kernel';
import { afterEach, describe, expect, it } from 'vitest';
import { post, server, signUp, type TestServer } from './helpers.ts';

let s: TestServer;
afterEach(() => s?.close());

const DAY = 86_400_000;
/** A day in season 2 (from 28 December 2026), and one in season 3. */
const IN2 = Date.UTC(2027, 0, 5, 12);
const IN3 = IN2 + 56 * DAY;
const idOf = async (cookie: string) =>
  (
    JSON.parse((await s.app.inject({ method: 'GET', url: '/api/me', headers: { cookie } })).body) as {
      player: { id: string };
    }
  ).player.id;
const gift = (at: number, worth: number): GameEvent => {
  const season = seasonAt(at)!.number;
  return { type: 'realmGiven', at, season, work: realmWorkIn(season), worth };
};

describe("the realm's work on the server", () => {
  it('asks the least of a realm with no givers before, tells each stage to every giver, and thanks them', async () => {
    s = await server();
    const [a, b] = [await idOf(await signUp(s, 'Alder')), await idOf(await signUp(s, 'Birch'))];
    const heard: [string, GameEvent[]][] = [];
    s.ctx.realmWorks.onStage = (id, events) => void heard.push([id, events]);
    expect(s.ctx.realmWorks.standing(a, IN2)).toMatchObject({
      season: 2,
      work: 'bridge',
      needed: REALM_WORK.LEAST,
      given: 0,
      givers: 0,
      finished: 0,
      thanks: null,
    });
    // Alder gives a fifth: the first stage, told to Alder; Birch then gives the rest, told to both.
    s.ctx.realmWorks.heard(a, [gift(IN2, REALM_WORK.LEAST / 5)]);
    expect(heard).toEqual([[a, [expect.objectContaining({ type: 'realmWorkStage', stage: 1, work: 'bridge' })]]]);
    s.ctx.realmWorks.heard(b, [gift(IN2 + 1000, REALM_WORK.LEAST)]);
    const stages = heard.slice(1).map(([id, [e]]) => `${id === a ? 'A' : 'B'}${(e as { stage: number }).stage}`);
    expect(stages.sort()).toEqual(['A2', 'A3', 'A4', 'A5', 'B2', 'B3', 'B4', 'B5']);
    expect(s.ctx.realmWorks.standing(b, IN2)!).toMatchObject({
      given: REALM_WORK.LEAST,
      mine: REALM_WORK.LEAST,
      givers: 2,
      finished: 1,
      thanks: { season: 2, work: 'bridge', names: ['Alder', 'Birch'], more: 0 },
    });
    // A gift to a finished work counts for nothing more.
    s.ctx.realmWorks.heard(a, [gift(IN2 + 2000, 999)]);
    expect(s.ctx.realmWorks.standing(a, IN2)!.mine).toBe(REALM_WORK.LEAST / 5);
    // Session 274: a raiser banned (often for a name that gave offence) is no longer named to the realm.
    s.ctx.store.sqlite.prepare('update players set banned_at = 1 where id = ?').run(a);
    expect(s.ctx.realmWorks.standing(b, IN2)!.thanks).toMatchObject({ names: ['Birch'], more: 0 });
  });

  it('asks a share for each player who gave the season before, and lets a deleted account’s gifts go', async () => {
    s = await server();
    const ids = [
      await idOf(await signUp(s, 'Alder')),
      await idOf(await signUp(s, 'Birch')),
      await idOf(await signUp(s, 'Cedar')),
    ];
    for (const id of ids) s.ctx.realmWorks.heard(id, [gift(IN2, REALM_WORK.COUNTED)]);
    expect(s.ctx.realmWorks.standing(ids[0], IN3)).toMatchObject({
      season: 3,
      work: 'great-hall',
      needed: 3 * REALM_WORK.PER_GIVER,
    });
    s.ctx.realmWorks.remove(ids[0]);
    expect(s.ctx.realmWorks.standing(ids[1], IN2)).toMatchObject({ givers: 2, given: 2 * REALM_WORK.COUNTED });
  });

  // Session 321: a gift of a single coin made its giver a share of next season's work (40M), so a newcomer
  // trying the tile, or a crowd of fresh accounts giving a coin each, raised the next work out of the realm's
  // reach; a giver counts towards it once their gifts reach a fortieth of a share.
  it('asks no share of a giver whose gifts were a token', async () => {
    s = await server();
    const ids = [
      await idOf(await signUp(s, 'Alder')),
      await idOf(await signUp(s, 'Birch')),
      await idOf(await signUp(s, 'Cedar')),
    ];
    s.ctx.realmWorks.heard(ids[0], [gift(IN2, 2 * REALM_WORK.COUNTED)]);
    s.ctx.realmWorks.heard(ids[1], [gift(IN2, 1)]);
    s.ctx.realmWorks.heard(ids[2], [gift(IN2, REALM_WORK.COUNTED - 1)]);
    s.ctx.realmWorks.heard(ids[1], [gift(IN3, 1)]);
    expect(s.ctx.realmWorks.standing(ids[0], IN3)).toMatchObject({ needed: REALM_WORK.LEAST });
  });

  // Session 321: a work finished stays finished (the comment on remove said so), yet its standing summed the
  // gifts left, so once a giver's account was deleted it read unfinished at a lower stage, and the save's Give took
  // gold the server would not count (heard() passes over a finished work's gifts): gold lost for nothing.
  it('stays finished when a giver who raised it deletes their account', async () => {
    s = await server();
    const [a, b] = [await idOf(await signUp(s, 'Alder')), await idOf(await signUp(s, 'Birch'))];
    s.ctx.realmWorks.heard(a, [gift(IN2, REALM_WORK.LEAST / 2)]);
    s.ctx.realmWorks.heard(b, [gift(IN2 + 1000, REALM_WORK.LEAST / 2)]);
    s.ctx.realmWorks.remove(a);
    expect(s.ctx.realmWorks.standing(b, IN2)).toMatchObject({ given: REALM_WORK.LEAST, needed: REALM_WORK.LEAST });
  });

  it('is written into a save in a season, and the save still writes', async () => {
    s = await server();
    s.clock.now = IN2;
    const cookie = await signUp(s, 'Alder');
    const start = { type: 'start', lane: 'gathering', action: { feature: 'woodcutting', id: 'pine-tree' } };
    const r = await post(s, '/api/game/command', { requestId: 'req-0000001', command: start }, cookie);
    expect(r.statusCode).toBe(200);
    const state = (JSON.parse(r.body) as { state: { features: Record<string, unknown> } }).state;
    expect(state.features['realm-work']).toMatchObject({ season: 2, work: 'bridge' });
  });
});
