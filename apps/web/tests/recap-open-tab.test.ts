// Session 330: the away recap came only with a page loaded afresh, so a player back to a tab left open (the
// way an idle game is left, and on a desktop the usual way back) found their lanes and numbers moved on
// without a word of the night: no recap, no Collect. The page asks the game again as it is shown, and the
// server's answer already carries the recap; it is now taken when the page was out of sight for a recap's time.
import { newState, RECAP_AFTER_MS } from '@idle-clash/kernel';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const T = Date.now();
const S0 = { ...newState(7, T), items: { gold: 10_000 } };
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const doc = { hidden: false, visibilityState: 'visible', seen: [] as (() => void)[] };
const show = (hidden: boolean) => {
  doc.hidden = hidden;
  doc.visibilityState = hidden ? 'hidden' : 'visible';
  for (const fn of doc.seen) fn();
};
/** What the server answers a read with: the recap, when the player gave no input for a recap's time. */
let away: unknown = null;
/** The notices the server keeps for the player. */
let notices: unknown[] = [];
/** A session ended under the page: the game's read is refused as not signed in. */
let ended = false;
/** What a command is answered with: the save as the page shows it. */
let answered: () => unknown = () => S0;
/** The save's lanes: a pine being cut, once the player has signed in again. */
let working: () => object = () => ({});
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
};

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(T);
  vi.stubGlobal('document', {
    get hidden() {
      return doc.hidden;
    },
    get visibilityState() {
      return doc.visibilityState;
    },
    addEventListener: (type: string, fn: () => void) => {
      if (type === 'visibilitychange') doc.seen.push(fn);
    },
  });
  vi.stubGlobal('WebSocket', undefined);
  vi.stubGlobal('fetch', (path: string) => {
    if (path === '/api/me')
      return Promise.resolve(json({ player: { id: 'p1', name: 'Rowan' }, flags: {}, email: { enabled: false } }));
    if (path === '/api/game' && ended)
      return Promise.resolve(new Response(JSON.stringify({ error: { code: 'notSignedIn' } }), { status: 401 }));
    if (path === '/api/game')
      return Promise.resolve(json({ state: { ...S0, ...working(), clock: Date.now() }, now: Date.now(), away }));
    if (path === '/api/notices') return Promise.resolve(json({ notices }));
    if (path === '/api/game/command')
      return Promise.resolve(
        json({ result: { ok: true }, duplicate: false, events: [], state: answered(), now: Date.now() }),
      );
    return Promise.resolve(json({}));
  });
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a tab left open', () => {
  it('tells the recap when the player comes back to it, and not for a glance elsewhere', async () => {
    const { boot } = await import('../src/game/session.ts');
    const { game } = await import('../src/game/store.ts');
    await boot();
    expect(game.get().away).toBeNull();
    const night = { from: T, to: T + 8 * 3_600_000, events: [], uncommon: 0, items: { 'pine-logs': 9_600 }, xp: {} };

    // A glance at another tab: the server may say no input came for a quarter of an hour, but the player was here.
    away = { ...night, to: T + 30_000 };
    show(true);
    vi.setSystemTime(T + 30_000);
    show(false);
    await settle();
    expect(game.get().away).toBeNull();

    // A night out of sight: back, the page tells what the night brought.
    away = night;
    // A siege met meanwhile, which a page asleep never heard on its channel: the bell and the recap read it now.
    const siege = { type: 'castleBesieged', at: T + 3_600_000, foe: 'Alder', outcome: 'graze', lost: 5_000, marks: 3 };
    notices = [siege];
    show(true);
    vi.setSystemTime(T + 30_000 + 8 * 3_600_000);
    expect(8 * 3_600_000).toBeGreaterThan(RECAP_AFTER_MS);
    show(false);
    await settle();
    expect(game.get().away).toEqual(night);
    expect(game.get().notices).toEqual([siege]);
  });

  it('takes a press on a page shown all the while as the player there', async () => {
    const { game } = await import('../src/game/store.ts');
    answered = () => game.get().state;
    game.collect();
    await settle();
    // Shown with nothing moving for an hour (no clock runs), then a press: no return, whatever the server says.
    away = { from: T, to: Date.now() + 3_600_000, events: [], uncommon: 0, items: {}, xp: {} };
    vi.setSystemTime(Date.now() + 3_600_000);
    game.command({ type: 'stoke' });
    vi.advanceTimersByTime(2_000);
    await settle();
    expect(game.get().away).toBeNull();
  });

  it('tells the recap after the machine slept with the page shown', async () => {
    const { game } = await import('../src/game/store.ts');
    // The fire burns, so the page's clock runs; the machine sleeps a night and no word of hiding comes.
    const night = { from: Date.now(), to: Date.now() + 8 * 3_600_000, events: [], uncommon: 0, items: {}, xp: {} };
    away = night;
    vi.setSystemTime(Date.now() + 8 * 3_600_000);
    vi.advanceTimersByTime(1_000);
    await settle();
    expect(game.get().away).toEqual(night);
  });

  it('says work as it lands again, signed in anew after a session ended on the way back', async () => {
    const { game, start } = await import('../src/game/store.ts');
    const { onGains } = await import('../src/game/gains.ts');
    game.collect();
    // Back after an hour to a session ended elsewhere (a password changed): the read that would tell the recap
    // is refused, and the return was left waiting to be told, the feed of gains held back for it.
    ended = true;
    show(true);
    vi.setSystemTime(Date.now() + 3_600_000);
    show(false);
    await settle();
    // Signed in again on the same page: a pine is cut, and its log is said as it lands.
    ended = false;
    away = null;
    const at = Date.now();
    const pine = { feature: 'woodcutting', id: 'pine-tree' };
    working = () => ({
      lastSeen: at,
      lanes: {
        ...S0.lanes,
        gathering: { ...S0.lanes.gathering, current: { action: pine, startedAt: at, endsAt: at + 3_000 } },
      },
    });
    await start({ woodcutting: true });
    const said: unknown[] = [];
    const off = onGains((g) => said.push(...g));
    vi.setSystemTime(at + 4_000);
    vi.advanceTimersByTime(1_000);
    off();
    expect(said).toContainEqual({ kind: 'item', item: 'pine-logs', count: 1 });
  });
});
