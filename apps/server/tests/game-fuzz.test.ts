// The game over HTTP under random play (session 326). The routes' random play (packages/features) runs the rules
// alone; here three players press every game command, feature route and castle action through the real server,
// with the realm's boss, the season's work, cheers and gifts mirrored into their saves as the server keeps them,
// and the clock moving in jumps of up to a day. After each press: no server fault, every save reads back with
// nothing to mend, and what the server counts from the saves' own events (strikes on the realm's boss, gold and
// materials given to the realm's work) is what those events said.
import { writeFileSync } from 'node:fs';
import { XP_TABLE } from '@idle-clash/content';
import { allSkills, FEATURES, recap } from '@idle-clash/features';
import type { GameEvent } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { post, server, signUp, signUpAdmin, type TestServer } from './helpers.ts';

const H = 3_600_000;
const ITEMS = FEATURES.flatMap((f) => (f.content.items ?? []).map((i) => i.id));
// Every action a lane can run: a feature's own and the expeditions' (a run, a boss, the realm's, the Deep).
const ACTIONS = FEATURES.flatMap((f) => Object.keys(f.rules).map((id) => ({ feature: f.id, id })));
const LANES = ['gathering', 'gathering2', 'artisan', 'combat'];
const ROUTES = FEATURES.flatMap((f) => Object.entries(f.routes).map(([name, route]) => ({ f: f.id, name, route })));
// Every event drawn as its line in the tray and the recap (session 327), the server's own among them.
const BAD = /NaN|undefined|Infinity|\{[a-zA-Z]+\}|[" (]-\d|\b(?:of|to|on|at|by|from|against|with|for|and|the) The\b/;
const drawn = (events: readonly GameEvent[], where: string) => {
  for (const e of events) {
    const line = recap.noticeLine(e);
    if (line) expect(line.text, `${where}: ${JSON.stringify(e)}`).not.toMatch(BAD);
  }
};

function generator(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4_294_967_296;
  };
}

describe('the game over HTTP under random play', () => {
  it('never faults, keeps every save sound and counts the realm as its events said', async () => {
    // A feature switched off (the owner's kill switch, session 282): `OFF=expeditions,deeds` plays with it off.
    const off = (process.env.OFF ?? '').split(',').filter(Boolean);
    const s: TestServer = await server({
      flags: { ...Object.fromEntries(FEATURES.map((f) => [f.id, !off.includes(f.id)])), notes: true },
    });
    // In the first season, its work standing, the realm's boss of the week up.
    s.clock.now = Date.UTC(2026, 10, 12, 9);
    const rand = generator(Number(process.env.SEED ?? 326));
    // An admin who acts on the players as they play (session 327): renames, bans and lifts them, gives and
    // takes items and XP, mends their saves.
    const warden = await signUpAdmin(s, 'Warden');
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
    const players: { cookie: string; id: string; name: string; banned?: boolean }[] = [];
    for (const [i, name] of ['Ashwin', 'Bryony', 'Cadell', 'Dunmore'].entries()) {
      const cookie = await signUp(s, name);
      const me = JSON.parse((await s.app.inject({ method: 'GET', url: '/api/me', headers: { cookie } })).body) as {
        player: { id: string };
      };
      const id = me.player.id;
      const saved = s.ctx.store.read(id, s.clock.now)!;
      const level = [40, 80, 99, 60][i];
      const state = {
        ...saved.doc.state,
        skills: Object.fromEntries(allSkills().map((k) => [k, { xp: XP_TABLE[level] }])),
        items: { ...Object.fromEntries(ITEMS.map((it) => [it, 30])), gold: 60_000_000 },
      };
      s.ctx.store.write(id, { ...saved.doc, state }, saved.rev, s.clock.now);
      players.push({ cookie, id, name });
      // Accounts made a week apart, so gifts may pass between them (session 254).
      s.clock.now += 8 * 24 * H;
    }

    const value = (key: string, example: unknown): unknown => {
      switch (key) {
        case 'item':
          return pick([...ITEMS, 'gold', 'no-such-item']);
        case 'count':
          return pick([1, 3, 50, 1_000]);
        case 'action':
          return pick(ACTIONS);
        case 'gold':
          return pick([0, 1, 1_000, 2_500_000]);
        case 'lots':
          return pick([1, 3, 1_000]);
        case 'region':
          return pick(['march', 'fen', 'peaks']);
        case 'hours':
          return pick([1, 2, 8]);
        case 'level':
          return pick([0, 1, 2, 10]);
        case 'on':
          return rand() < 0.5;
        default:
          return example;
      }
    };
    // Strikes and gifts each player's events told, by player: a deleted account's go with it.
    const strikes = new Map<string, number>();
    const given = new Map<string, number>();
    const add = (m: Map<string, number>, id: string, n: number) => m.set(id, (m.get(id) ?? 0) + n);
    const hear = (player: string, events: readonly GameEvent[]) => {
      for (const e of events) {
        if (e.type === 'realmFought' && e.won) add(strikes, player, 1);
        if (e.type === 'realmGiven') add(given, player, e.worth);
        if (process.env.KINDS) kinds.set(e.type, (kinds.get(e.type) ?? 0) + 1);
      }
    };
    const kinds = new Map<string, number>();
    const sum = (m: Map<string, number>) => players.reduce((n, p) => n + (m.get(p.id) ?? 0), 0);

    // What every change announced, as the page's live channel hears it (a castle press's answer carries none).
    const publish = s.ctx.live.publish.bind(s.ctx.live);
    s.ctx.live.publish = (player, message) => {
      if (message.type === 'events') {
        hear(player, message.events);
        drawn(message.events, 'live');
      }
      publish(player, message);
    };
    const names: string[] = [];
    const signIn = async (who: (typeof players)[number]) => {
      const r = await s.app.inject({
        method: 'POST',
        url: '/api/auth/sign-in',
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ name: who.name, password: 'a long enough secret' }),
      });
      expect(r.statusCode, r.body).toBeLessThan(300);
      who.cookie = String(r.headers['set-cookie']).split(';')[0];
    };
    let n = 0;
    for (let step = 0; step < Number(process.env.STEPS ?? 900); step++) {
      s.clock.now += rand() < 0.1 ? Math.floor(rand() * 24 * H) : Math.floor(rand() * 20 * 60_000);
      // Halfway, one player deletes their account: the others go on cheering, gifting and reading notices that
      // named them.
      if (step === Math.floor(Number(process.env.STEPS ?? 900) / 2)) {
        const gone = players.pop()!;
        if (gone.banned) await post(s, '/api/admin/ban', { playerId: gone.id, banned: false }, warden);
        const r = await post(
          s,
          '/api/account/delete',
          { password: 'a long enough secret', confirm: true },
          gone.cookie,
        );
        expect(r.statusCode).toBeLessThan(300);
        names.push(gone.name);
      }
      const me = pick(players);
      const other = pick(players.filter((p) => p !== me));
      const kind = rand();
      let res;
      if (kind < 0.35) {
        const r = pick(ROUTES);
        const example = (r.route.example ?? {}) as Record<string, unknown>;
        const input = Object.fromEntries(Object.entries(example).map(([k, v]) => [k, value(k, v)]));
        res = await post(s, `/api/f/${r.f}/${r.name}`, { requestId: `req-fz-${++n}`, input }, me.cookie);
      } else if (kind < 0.75) {
        const command = pick([
          { type: 'start', lane: 'combat', action: { feature: 'expeditions', id: 'realm' } },
          { type: 'start', lane: pick(LANES), action: pick(ACTIONS) },
          { type: 'queueNext', lane: pick(LANES), action: pick(ACTIONS) },
          { type: 'stop', lane: pick(LANES) },
          { type: 'stoke' },
        ]);
        res = await post(s, '/api/game/command', { requestId: `req-fz-${++n}`, command }, me.cookie);
      } else if (kind < 0.85) {
        // The castle's war between the players (session 328), lords renamed, banned and deleted among them.
        const day = new Date(s.clock.now).toISOString().slice(0, 10);
        const target = pick([other.id, `merc:${day}:${Math.floor(rand() * 5)}`]);
        const share = () => {
          const a = Math.floor(rand() * 101);
          const b = Math.floor(rand() * (101 - a));
          return [a, b, 100 - a - b];
        };
        const action = pick([
          { type: 'callToArms' },
          { type: 'edict', edict: pick(['harvest', 'vigor', 'fortune', null]) },
          { type: 'deposit', gold: 1 + Math.floor(rand() * 5_000_000) },
          { type: 'withdraw', all: true },
          {
            type: 'upgrade',
            id: pick(['walls', 'deepVault', 'watchtower', 'spyGuild', 'vanguard', 'outriders', 'siege']),
            materials: rand() < 0.5,
          },
          { type: 'drill', unit: pick(['vanguard', 'outriders', 'siege']), times: 1 + Math.floor(rand() * 3) },
          { type: 'mend', what: pick(['walls', 'wounds']) },
          { type: 'offense', shares: share() },
          { type: 'incursion' },
          { type: 'legend' },
          { type: 'siege', target },
          { type: 'siege', target },
          {
            type: 'spy',
            target: pick([other.id, 'fortress:1', target]),
            mission: pick(['scout', 'poison', 'sabotage', 'forge']),
          },
        ]);
        res = await post(s, '/api/castle/act', { requestId: `req-fz-${++n}`, action }, me.cookie);
        if (process.env.KINDS)
          kinds.set(
            `act ${action.type} ${res.statusCode} ${res.body.slice(0, 60)}`,
            (kinds.get(`act ${action.type} ${res.statusCode} ${res.body.slice(0, 60)}`) ?? 0) + 1,
          );
        if (rand() < 0.2) {
          const read = await s.app.inject({
            method: 'GET',
            url: pick(['/api/castle', '/api/castle/targets']),
            headers: { cookie: me.cookie },
          });
          expect(read.statusCode, read.body.slice(0, 300)).toBeLessThan(500);
        }
        if (res.statusCode === 404 || res.statusCode === 409 || res.body.includes('"noCastle"'))
          res = await post(s, '/api/castle/open', { requestId: `req-fz-${++n}` }, me.cookie);
      } else if (kind < 0.89) {
        res = await post(s, `/api/${pick(['cheer', 'gift'])}`, { name: pick([other.name, ...names]) }, me.cookie);
      } else if (kind < 0.93) {
        const who = pick(players);
        const act = rand();
        if (act < 0.2) {
          const was = who.name;
          who.name = `${was.slice(0, 10)}${Math.floor(rand() * 1_000)}`;
          res = await post(s, '/api/admin/rename', { playerId: who.id, name: who.name }, warden);
          if (res.statusCode !== 200) who.name = was;
          else names.push(was);
        } else if (act < 0.35) {
          who.banned = !who.banned;
          res = await post(s, '/api/admin/ban', { playerId: who.id, banned: who.banned }, warden);
          // A ban ends their sessions: lifted, they sign in again.
          if (!who.banned) await signIn(who);
        } else if (act < 0.7) {
          const item = pick([...ITEMS, 'gold']);
          const count = pick([1, 50, -1, -50, -1_000_000]);
          res = await post(s, '/api/admin/grant', { playerId: who.id, item, count, reason: `Step ${step}` }, warden);
        } else if (act < 0.85) {
          const skill = pick(allSkills());
          res = await post(
            s,
            '/api/admin/xp',
            { playerId: who.id, skill, xp: 5_000_000, reason: `Step ${step}` },
            warden,
          );
        } else res = await post(s, '/api/admin/mend', { playerId: who.id }, warden);
      } else {
        const url = pick(['/api/game', '/api/notices', '/api/hiscores', '/api/profile']);
        res =
          url === '/api/profile'
            ? await post(s, url, { name: pick([other.name, ...names]) }, me.cookie)
            : await s.app.inject({ method: 'GET', url, headers: { cookie: me.cookie } });
      }
      expect(res.statusCode, `step ${step}: ${res.body.slice(0, 300)}`).toBeLessThan(500);
      // A session lapses after its thirty days (the clock jumps); a player not banned signs in again.
      if (res.statusCode === 401 && !me.banned) await signIn(me);
      if (res.statusCode === 200 && res.body.startsWith('{"notices"'))
        drawn((JSON.parse(res.body) as { notices: GameEvent[] }).notices, 'notices');
      for (const p of players) expect(s.ctx.store.read(p.id, s.clock.now)!.repairs, `step ${step}`).toEqual([]);
    }
    if (process.env.KINDS) writeFileSync(process.env.KINDS, JSON.stringify([...kinds].sort()));
    // Each ladder says what each player's save holds as last written (session 328).
    for (const p of players) {
      const state = s.ctx.store.read(p.id, s.clock.now)!.doc.state;
      const you = s.ctx.hiscores.ladder('total', p.id).you;
      if (p.banned) continue;
      expect(you?.xp, p.name).toBe(allSkills().reduce((n, k) => n + Math.floor(state.skills[k]?.xp ?? 0), 0));
      for (const k of allSkills())
        expect(s.ctx.hiscores.ladder(k, p.id).you?.xp ?? 0, `${p.name} ${k}`).toBe(
          Math.floor(state.skills[k]?.xp ?? 0),
        );
    }
    const counted = s.ctx.store.sqlite.prepare('select coalesce(sum(strikes), 0) n from realm_strikes').get() as {
      n: number;
    };
    expect(counted.n).toBe(sum(strikes));
    const gifts = s.ctx.store.sqlite.prepare('select coalesce(sum(worth), 0) n from realm_work_gifts').get() as {
      n: number;
    };
    expect(gifts.n).toBe(sum(given));
  }, 300_000);
});
