// Scratch (not committed): grown players visit over two weeks across the day, week, season and year turns,
// pressing real routes; after every visit every slot, the recap and the tray are drawn and their words
// scanned, and each save is held to its invariants.
import { FEATURES, goalsOf, recap, totalLevel } from '@idle-clash/features';
import { countOf, LANE_IDS, seeded, type GameEvent, type State } from '@idle-clash/kernel';
import { styleOf } from '../../../packages/features/src/shared/combat/state.ts';
import { writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { skillActions } from '../../../packages/features/src/shared/catalog.ts';
import { skillLevel } from '../../../packages/features/src/shared/skill.ts';
import { sage } from '../../../tools/verify/web/sage.ts';
import { elder, keeper } from '../../../tools/verify/web/elder.ts';
import { crowd, CROWD, veteran } from '../../../tools/verify/web/veteran.ts';
import { castles } from '../../../tools/verify/web/castles.ts';
import { post, server, signUp, type TestServer } from './helpers.ts';

let s: TestServer;
afterAll(() => s?.close());
const DAY = 86_400_000;
const found = new Map<string, string>();
const flag = (kind: string, where: string, text: string) => {
  const key = `${kind} | ${where} | ${text.slice(0, 160)}`;
  if (!found.has(kind + where + text.slice(0, 60))) found.set(kind + where + text.slice(0, 60), key);
};
let seed = Number(process.env.SIM_SEED ?? 7);
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
let n = 0;
const rid = () => `simulate-${String(++n)}`;
const allEvents: GameEvent[] = [];

const PLURAL = /\b1 (fights|strikes|goals|marks|meals|days|hours|deeds|finds|lots|items|times|levels|wins|depths|ranks|steps|players|bounties|gifts|cheers|caches|seasons|weeks|completions|sieges|reports)\b/;
function scan(where: string, v: unknown): void {
  if (typeof v === 'string') {
    if (/NaN|undefined|Infinity|\[object|\{[a-zA-Z]+\}|null\b/.test(v)) flag('BAD WORD', where, v);
    if (PLURAL.test(v)) flag('PLURAL', where, v);
    if (/(^|[\s(])-\d/.test(v) && !/[−-]\d+%/.test(v)) flag('NEGATIVE', where, v);
    if (/ {2}| \.|\.\.(?!\.)|,,|: \.|\( \)|\(\)|^ | $|\s,/.test(v)) flag('PUNCT', where, v);
    if (/\b0 more\b|\b0 (fights|strikes|marks|meals)\b/.test(v)) flag('ZERO', where, v);
    return;
  }
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) flag('NUMBER', where, String(v));
    return;
  }
  if (Array.isArray(v)) return v.forEach((x, i) => scan(`${where}[${String(i)}]`, x));
  if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) scan(`${where}.${k}`, x);
}

async function idOf(cookie: string) {
  const r = await s.app.inject({ method: 'GET', url: '/api/me', headers: { cookie } });
  return (JSON.parse(r.body) as { player: { id: string } }).player.id;
}
const save = (id: string) => s.ctx.store.read(id, s.clock.now)!.doc.state;
function write(id: string, f: (st: State) => State) {
  const saved = s.ctx.store.read(id, s.clock.now)!;
  s.ctx.store.write(id, { ...saved.doc, state: f(saved.doc.state) }, saved.rev, s.clock.now);
}
async function get(cookie: string, url: string) {
  s.clock.now += 300;
  const r = await s.app.inject({ method: 'GET', url, headers: { cookie } });
  if (r.statusCode >= 500) flag('500', url, r.body);
  return JSON.parse(r.body || '{}') as Record<string, unknown>;
}
async function act(who: string, cookie: string, feature: string, route: string, input: unknown) {
  s.clock.now += 400;
  const r = await post(s, `/api/f/${feature}/${route}`, { requestId: rid(), input }, cookie);
  if (r.statusCode >= 500) flag('500', `${feature}/${route}`, r.body);
  if (r.statusCode === 400) flag('400', `${who} ${feature}/${route}`, `${JSON.stringify(input)} ${r.body}`);
  const body = JSON.parse(r.body || '{}') as { result?: unknown; events?: GameEvent[] };
  allEvents.push(...(body.events ?? []));
  return body.result as { ok?: boolean } | undefined;
}
async function cmd(cookie: string, command: unknown) {
  s.clock.now += 400;
  const r = await post(s, '/api/game/command', { requestId: rid(), command }, cookie);
  if (r.statusCode >= 500) flag('500', 'command', r.body);
  if (r.statusCode === 400) flag('400', 'command', `${JSON.stringify(command)} ${r.body}`);
  const body = JSON.parse(r.body || '{}') as { events?: GameEvent[] };
  allEvents.push(...(body.events ?? []));
}

function invariants(who: string, st: State, now: number) {
  for (const [k, v] of Object.entries(st.items))
    if (!Number.isInteger(v) || v < 0) flag('ITEM', who, `${k}=${String(v)}`);
  for (const lane of LANE_IDS) {
    const l = st.lanes[lane] as { next?: { id: string } | null; then?: { id: string }[] };
    const q = [l.next, ...(l.then ?? [])].filter(Boolean);
    if (q.length > 3) flag('QUEUE', who, `${lane} ${String(q.length)}`);
  }
  const e = st.features.expeditions as { bossLeft?: Record<string, number>; realm?: { left?: number } } | undefined;
  for (const [b, v] of Object.entries(e?.bossLeft ?? {})) if (v < 0 || v > 2) flag('BANK', who, `${b}=${String(v)}`);
  if ((e?.realm?.left ?? 0) > 2) flag('BANK', who, `realm=${String(e?.realm?.left)}`);
  const g = goalsOf(st);
  if (g.gifted > g.opened) flag('GIFTED', who, `${String(g.gifted)}>${String(g.opened)}`);
  const combat = st.features.combat as { worn?: Record<string, string> } | undefined;
  for (const [slot, item] of Object.entries(combat?.worn ?? {}))
    if (item && countOf(st, item) < 1) flag('WORN', who, `${slot}=${item} not held`);
  const d = st.features.deeds as { followed?: string[] } | undefined;
  if ((d?.followed?.length ?? 0) > 3) flag('FOLLOW', who, String(d?.followed?.length));
  if (st.lastSeen > now + 1000) flag('TIME', who, `lastSeen ahead ${String(st.lastSeen - now)}`);
}

function draw(who: string, st: State, now: number) {
  for (const f of FEATURES)
    for (const [slot, fill] of Object.entries(f.slots ?? {})) {
      try {
        scan(`${who} ${f.id}:${slot}`, fill({ state: st, now }));
      } catch (err) {
        flag('THROW', `${who} ${f.id}:${slot}`, err instanceof Error ? (err.stack ?? err.message) : String(err));
      }
    }
}


const slotOf = (fid: string, slot: string, st: State, now: number) =>
  FEATURES.find((f) => f.id === fid)!.slots![slot]({ state: st, now }) as Record<string, unknown> | null;
const runRoute = (fid: string, route: string, st: State, input: unknown, now: number) =>
  (FEATURES.find((f) => f.id === fid)!.routes![route].run(st, input as never, now) as { result: { ok?: boolean; changed?: number; count?: number } }).result;
function offers(who: string, st: State, now: number) {
  const mismatch = (what: string, said: unknown, did: unknown) => flag('OFFER', `${who} ${what}`, `said ${JSON.stringify(said)} did ${JSON.stringify(did)}`);
  // The steading's works: ready ⇔ raised.
  const stead = slotOf('steading', 'hearth.steading', st, now) as { works?: { id: string; ready: boolean }[] } | null;
  for (const w of stead?.works ?? []) {
    const r = runRoute('steading', 'raise', st, { work: w.id }, now);
    if (!!r.ok !== w.ready) mismatch(`work ${w.id}`, w.ready, r);
  }
  // The pedlar's lots: ready ⇔ handed in; Hand in all offered ⇔ two or more ready.
  const ped = slotOf('pedlar', 'hearth.pedlar', st, now) as { lots: { kind: string; ready: boolean; done: boolean }[]; all: string | null } | null;
  if (ped) {
    for (const l of ped.lots) {
      const r = runRoute('pedlar', 'handIn', st, { kind: l.kind }, now);
      if (!!r.ok !== l.ready) mismatch(`pedlar ${l.kind}`, l, r);
    }
    const ready = ped.lots.filter((l) => l.ready).length;
    if ((ped.all !== null) !== ready > 1) mismatch('pedlar all', ped.all, ready);
  }
  // Sell finds and Sell old gear: offered ⇔ something sold.
  const cap = slotOf('storehouse', 'store.capacity', st, now) as { sellFinds: unknown; sellGear: unknown } | null;
  if (cap) {
    const f = runRoute('storehouse', 'sellFinds', st, {}, now);
    if ((cap.sellFinds !== null) !== !!f.ok) mismatch('sellFinds', cap.sellFinds !== null, f);
    const g = runRoute('storehouse', 'sellGear', st, {}, now);
    if ((cap.sellGear !== null) !== !!g.ok) mismatch('sellGear', cap.sellGear !== null, g);
  }
  // Wear your best: offered ⇔ it changes something.
  const lo = slotOf('combat', 'combat.loadout', st, now) as { better?: boolean } | null;
  const style = styleOf(st);
  if (lo && style) {
    const r = runRoute('combat', 'wearBest', st, { style }, now);
    if (!!lo.better !== (r.ok === true && (r.changed ?? 0) > 0)) mismatch(`better ${style}`, lo.better, r);
  }
  // Claim all: offered ⇔ two or more claimed.
  const goals = slotOf('goals', 'hearth.goals', st, now) as { claimAll?: string | null } | null;
  if (goals) {
    const r = runRoute('goals', 'claimAll', st, {}, now);
    const n = r.ok ? (r.count ?? 0) : 0;
    if ((goals.claimAll != null) !== n > 1) mismatch('claimAll', goals.claimAll, r);
  }
  // A boss ready ⇔ its fight starts.
  const bosses = slotOf('expeditions', 'combat.bosses', st, now) as unknown as { id: string; ready: boolean }[] | null;
  for (const b of bosses ?? []) {
    const r = s.ctx.engine.command(st, now, { type: 'start', lane: 'combat', action: { feature: 'expeditions', id: b.id } }, seeded(1)).result as { ok: boolean };
    if (r.ok !== b.ready) mismatch(`boss ${b.id}`, b, r);
  }
  // The Hearth's errands: each a thing that can be done now.
  const errands = FEATURES.flatMap((f) => {
    const fill = f.slots?.['hearth.errands'];
    return fill ? ((fill({ state: st, now }) as { text: string }[] | null) ?? []) : [];
  });
  const starts = (id: string) =>
    (s.ctx.engine.command(st, now, { type: 'start', lane: 'combat', action: { feature: 'expeditions', id } }, seeded(1)).result as { ok: boolean }).ok;
  for (const e of errands) {
    const t = e.text;
    const why = (id: string) => JSON.stringify(s.ctx.engine.command(st, now, { type: 'start', lane: 'combat', action: { feature: 'expeditions', id } }, seeded(1)).result) + ' lane:' + JSON.stringify(st.lanes.combat.current?.action) + ' next:' + JSON.stringify((st.lanes.combat as { next?: unknown }).next);
    if (/^Strike the realm/.test(t) && !starts('realm')) mismatch('errand', t, 'realm refused ' + why('realm'));
    if (/can be fought|fights? banked|boss fights wait/.test(t)) {
      const rows = (slotOf('expeditions', 'combat.bosses', st, now) as unknown as { id: string }[] | null) ?? [];
      if (!rows.some((b) => starts(b.id))) mismatch('errand', t, 'no boss starts ' + rows.map((b) => b.id + ':' + why(b.id)).slice(0, 2).join(' / '));
    }
    if (/is done: claim it/.test(t) && !runRoute('combat', 'bountyClaim', st, {}, now).ok) mismatch('errand', t, 'claim refused');
    if (/take your share/.test(t) && !runRoute('expeditions', 'share', st, {}, now).ok) mismatch('errand', t, 'share refused');
    if (/sent you a gift/.test(t)) {
      const w = (st.features.gifts as { waiting?: { id: number }[] } | undefined)?.waiting ?? [];
      if (!w.length || !runRoute('goals', 'openGift', st, { id: w[0].id }, now).ok) mismatch('errand', t, 'gift refused');
    }
  }
  // The day's swap: offered ⇔ taken (session 306).
  const gs = slotOf('goals', 'hearth.goals', st, now) as { rows?: { id: string; alt?: string; button?: { command?: unknown } | null; state?: string }[] } | null;
  const daily = gs?.rows?.find((r) => r.id === 'daily');
  if (daily) {
    const r = runRoute('goals', 'swapDaily', st, {}, now);
    if (!!daily.alt !== !!r.ok) mismatch('daily swap', daily.alt ?? null, r);
  }
  // Every goal's Start begins its work (session 311).
  for (const row of gs?.rows ?? []) {
    const c = row.button?.command;
    if (!c) continue;
    const r = s.ctx.engine.command(st, now, c as never, seeded(1)).result as { ok: boolean };
    if (!r.ok) mismatch('goal start ' + row.id, c, r);
  }
  // A boss's challenge: Raise and Lower offered ⇔ taken (session 307).
  for (const b of (bosses ?? []) as unknown as { id: string; challenge?: { up: number | null; down: number | null } }[]) {
    if (!b.challenge) continue;
    for (const lv of [b.challenge.up, b.challenge.down]) if (lv !== null && !runRoute('expeditions', 'challenge', st, { boss: b.id, level: lv }, now).ok) mismatch('challenge ' + b.id, lv, 'refused');
  }
  // Fight today's bosses: offered ⇔ set.
  const round = slotOf('expeditions', 'combat.round', st, now) as { running?: boolean } | null;
  const rr = runRoute('expeditions', 'round', st, {}, now);
  // Offered while two fights or more wait (session 239), so one alone is not a mismatch.
  if (round !== null && !round.running && !rr.ok) mismatch('round', round, rr);
}

describe('a meticulous play-through', () => {
  it('plays two weeks across the turns', async () => {
    s = await server({ readsPerMinute: 1_000_000 });
    const start = Number(process.env.SIM_START ?? Date.UTC(2026, 11, 20, 9)); // a Sunday, a week before the second season and the year's turn
    const names = ['Sage', 'Keeper', 'Elder', 'Veteran', 'Squire', CROWD[2], 'Newb'];
    const cookies: Record<string, string> = {};
    const ids: Record<string, string> = {};
    s.clock.now = start - 70 * DAY;
    for (const nm of names) {
      if (nm === 'Newb') s.clock.now = start - 2 * 3_600_000;
      cookies[nm] = await signUp(s, nm);
      ids[nm] = await idOf(cookies[nm]);
      s.clock.now += 9 * DAY;
    }
    s.clock.now = start;
    for (const nm of names) {
      const r = await s.app.inject({
        method: 'POST',
        url: '/api/auth/sign-in',
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ name: nm, password: 'a long enough secret' }),
      });
      cookies[nm] = String(r.headers['set-cookie']).split(';')[0];
    }
    write(ids.Sage, (st) => sage(s.ctx, st, start));
    write(ids.Elder, (st) => elder(s.ctx, st, start));
    write(ids.Keeper, (st) => keeper(s.ctx, st, start));
    write(ids.Veteran, (st) => veteran(s.ctx, st, start));
    write(ids.Squire, (st) => crowd(st, 0));
    write(ids[CROWD[2]], (st) => crowd(st, 2));
    const lv = (nm: string) => totalLevel(save(ids[nm]));
    castles(
      s.ctx,
      { squire: ids.Squire, elder: ids.Elder, rival: ids[CROWD[2]], keeper: ids.Keeper, sage: ids.Sage },
      start,
      { squire: lv('Squire'), elder: lv('Elder'), rival: lv(CROWD[2]), keeper: lv('Keeper'), sage: lv('Sage') },
    );
    // Who visits when: each a pattern of absences.
    const next: Record<string, number> = Object.fromEntries(names.map((nm, i) => [nm, start + i * 600_000]));
    const gap = (nm: string) =>
      nm === 'Newb' ? pick([10, 30, 90]) * 60_000 : nm === 'Squire' ? pick([2, 8, 30]) * 3_600_000 : pick([0.2, 1, 6, 11, 20]) * 3_600_000;
    const end = start + 15 * DAY;
    let visits = 0;
    while (true) {
      const nm = names.reduce((a, b) => (next[a] <= next[b] ? a : b));
      if (next[nm] > end) break;
      s.clock.now = Math.max(s.clock.now, next[nm]);
      // The server's clock steps back two hours once (session 274): nothing should be mended or lost.
      if (visits === 150) s.clock.now -= 2 * 3_600_000;
      // A player banned partway (their name kept from the realm).
      if (visits === 300) s.ctx.store.sqlite.prepare('update players set banned_at = ? where id = ?').run(s.clock.now, ids[CROWD[2]]);
      if (visits >= 300 && nm === CROWD[2]) { next[nm] = end + 1; continue; }
      const c = cookies[nm];
      const id = ids[nm];
      visits++;
      const game = await get(c, '/api/game');
      const away = game.away as Parameters<typeof recap.recapLines>[0] | null | undefined;
      const notices = ((await get(c, '/api/notices')).notices ?? []) as GameEvent[];
      if (away) scan(`${nm} recap`, recap.recapLines(away, notices.filter((e) => e.at >= s.clock.now - (away as { ms?: number }).ms! - 1)));
      for (const ev of notices) scan(`${nm} notice:${ev.type}`, recap.noticeLine(ev));
      allEvents.push(...notices);
      // Ordinary play.
      await act(nm, c, 'goals', 'claimAll', {});
      await act(nm, c, 'pedlar', 'handInAll', {});
      if (rnd() < 0.6) await act(nm, c, 'expeditions', 'round', {});
      const st = save(id);
      const gifts = (st.features.gifts as { waiting?: { id: number }[] } | undefined)?.waiting ?? [];
      if (gifts.length) await act(nm, c, 'goals', 'openGift', { id: gifts[0].id });
      for (let k = 0; k < 4; k++) {
        const r = rnd();
        const st2 = save(id);
        const held = Object.keys(st2.items).filter((i) => i !== 'gold');
        if (r < 0.25) {
          const sk = pick(skillActions());
          const open = sk.actions.filter((a) => (a.level ?? 1) <= skillLevel(st2, sk.skill));
          if (!open.length) continue;
          const a = pick(open);
          const lane = a.takes?.length ? 'artisan' : 'gathering';
          await cmd(c, { type: rnd() < 0.5 ? 'start' : 'queueNext', lane, action: { feature: sk.feature, id: a.id } });
        } else if (r < 0.3) await cmd(c, { type: 'clearNext', lane: pick(['gathering', 'artisan', 'combat']) });
        else if (r < 0.35) await act(nm, c, 'combat', 'wearBest', { style: pick(['melee', 'archery', 'magic']) });
        else if (r < 0.4) await act(nm, c, 'storehouse', 'sellFinds', {});
        else if (r < 0.44) await act(nm, c, 'storehouse', 'sellGear', {});
        else if (r < 0.5 && held.length) await act(nm, c, 'storehouse', 'lock', { item: pick(held), on: rnd() < 0.6 });
        else if (r < 0.55) await act(nm, c, 'smithing', 'temper', { slot: pick(['weapon', 'helm', 'body', 'legs']) });
        else if (r < 0.62)
          await act(nm, c, 'expeditions', 'setOut', { region: pick(['march', 'fen', 'peaks']), hours: pick([1, 2, 4, 8]), road: pick(['high-pass', 'low-road']) });
        else if (r < 0.65) await act(nm, c, 'expeditions', 'descend', {});
        else if (r < 0.68) await act(nm, c, 'expeditions', 'again', { on: rnd() < 0.7 });
        else if (r < 0.72) await act(nm, c, 'steading', 'raise', { work: pick(['woodyard', 'workshop', 'training-yard', 'smokehouse', 'watchtower', 'shrine']) });
        else if (r < 0.75) {
          const gold = Math.floor(countOf(st2, 'gold') * 0.05);
          if (gold > 0) await act(nm, c, 'steading', 'give', { gold });
        } else if (r < 0.8 && held.length) await act(nm, c, 'storehouse', 'sell', { item: pick(held), count: 1 });
        else if (r < 0.85) await act(nm, c, 'combat', 'bountyClaim', {});
        else if (r < 0.86) await act(nm, c, 'goals', 'swap', { task: pick([0, 1, 2, 3]) });
        else if (r < 0.87) await act(nm, c, 'goals', 'swapDaily', {});
        else if (r < 0.88) await act(nm, c, 'expeditions', 'challenge', { boss: pick(['barrow-king', 'troll-chief', 'mire-mother', 'storm-roc', 'ember-wyrm']), level: pick([0, 1, 2, 3, 10]) });
        else if (r < 0.92) await act(nm, c, 'expeditions', 'relic', { relic: pick(['heartwood-charm', 'deep-satchel', 'nope']) });
        else if (r < 0.96) await cmd(c, { type: 'stoke' });
        else {
          await post(s, '/api/castle/act', { requestId: rid(), action: { type: 'claimCall' } }, c);
          await post(s, '/api/castle/act', { requestId: rid(), action: { type: 'upgrade', id: pick(['walls', 'deepVault', 'watchtower', 'spyGuild']), materials: true } }, c);
        }
      }
      // A friend now and then.
      if (rnd() < 0.15) {
        const other = pick(names.filter((x) => x !== nm));
        await post(s, '/api/cheer', { name: other }, c);
        await post(s, '/api/gift', { name: other }, c);
      }
      const now = s.clock.now;
      const after = save(id);
      invariants(nm, after, now);
      draw(nm, after, now);
      offers(nm, after, now);
      for (const other of names.filter((x) => x !== nm).slice(0, 1)) {
        const card = await post(s, '/api/profile', { name: other }, c);
        scan(`${nm} card:${other}`, JSON.parse(card.body || '{}'));
      }
      if (visits % 15 === 0) scan(`${nm} hiscores`, await get(c, '/api/hiscores'));
      scan(`${nm} castle`, await get(c, '/api/castle'));
      next[nm] = s.clock.now + gap(nm);
    }
    const damaged = s.ctx.store.sqlite.prepare('select player_id, repairs from damaged_saves').all();
    if (damaged.length) flag('DAMAGED', 'saves', JSON.stringify(damaged).slice(0, 400));
    writeFileSync('/tmp/claude-0/-home-claude/8fc8c9a3-2682-5b1c-83af-f8358807c362/scratchpad/sim-events.json', JSON.stringify(allEvents));
    writeFileSync(`/tmp/claude-0/-home-claude/8fc8c9a3-2682-5b1c-83af-f8358807c362/scratchpad/found-${process.env.SIM_SEED ?? 7}.txt`, `${String(visits)} visits\n` + [...found.values()].sort().join('\n'));
    console.log(`${String(visits)} visits, ${String(allEvents.length)} events\n` + [...found.values()].sort().join('\n'));
    expect(visits).toBeGreaterThan(50);
  }, 1_800_000);
});
