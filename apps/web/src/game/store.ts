// The game as the page sees it, loaded once a player is signed in (session.ts loads it). The server
// keeps the save; the page runs the same kernel engine to show time passing between answers, and
// takes the server's state whenever one arrives (a command's answer, the live channel, or a fresh
// read when the tab comes back). The clock ticks only while something is moving, so a resting page
// uses no CPU.
import { actionRegistry, FEATURES, type Feature, type Json } from '@idle-clash/features';
import { cameLate } from '../latest.ts';
import { outbox } from './outbox.ts';
import { toldOf } from './told.ts';
import { keptNotices, rereadNotices } from './notices-kept.ts';
import {
  createEngine,
  RECAP_AFTER_MS,
  seeded,
  type ActionRef,
  type AwaySummary,
  type Command,
  type CommandResult,
  type GameEvent,
  type LaneId,
  type State,
} from '@idle-clash/kernel';
import { keepTrying } from '../keep-trying.ts';
import { api, ApiError, requestId } from '../api.ts';
import { onConnection, setConnected } from './connection.ts';
import { announceGains } from './gains.ts';
import { openLive } from './live.ts';
import { refreshMail, setUnreadMail } from './mail.ts';
import { setBanner } from './banner.ts';
import { askName, bounceOf, handled, renamed, sessionStore, signedOut } from './session.ts';
import { serverNow, setServerTime } from './clock.ts';

export interface GameView {
  state: State;
  now: number;
  events: GameEvent[];
  features: readonly Feature[];
  /** The server's notices (newest first): the tray adds this page's own events to them. */
  notices: GameEvent[];
  /** What happened while the player was away, until they collect it. */
  away: AwaySummary | null;
}

let features: readonly Feature[] = [];
let view: GameView | null = null;
let engine = createEngine(actionRegistry([], () => true));
/** Prediction runs on the server's time (./clock.ts). */
const clock = serverNow;
/** The server's time now, for what must land between the clock's once-a-second ticks (the arena). */
export { serverNow };

const listeners = new Set<() => void>();
const emit = () => {
  for (const l of listeners) l();
};
let timer: ReturnType<typeof setInterval> | null = null;
let live: { close: () => void } | null = null;
/** Changes sent and not yet answered. While any are, the page's guess already includes them, so
 *  an older state from the server (a live message, an earlier answer) would undo them on screen. */
let inFlight = 0;

function stopClock() {
  if (timer) clearInterval(timer);
  timer = null;
}

const busy = (s: State, now: number) => now < s.fireUntil || Object.values(s.lanes).some((l) => l.current);

function publish(next: GameView) {
  view = next;
  emit();
  if (busy(next.state, next.now)) timer ??= setInterval(tick, 1000);
  else stopClock();
}

/** When the page was last in front of the player: a tick while it is shown, or the moment it was hidden. */
let shownAt = Date.now();
/** Back after a recap's time out of sight: the next read's recap is told (session 330). */
let returning = false;
/** Notes the page shown now; out of sight a recap's time before it (hidden, or the machine asleep), the player
 *  is back, and the game is read again for what happened meanwhile. */
function shown(): boolean {
  const back = Date.now() - shownAt >= RECAP_AFTER_MS;
  if (back) returning = true;
  shownAt = Date.now();
  return back;
}

function tick() {
  if (document.hidden || !view) return;
  if (shown()) void resync();
  const now = clock();
  const out = engine.advance(view.state, now, seeded(view.state.seed));
  // Back after a while, the recap tells what came; the feed is for work seen landing.
  if (!returning) announceGains(view.state, out.state);
  publish({ ...view, state: out.state, now, events: [...view.events, ...out.events].slice(-50) });
}

/** Takes the server's word for the save, unless a change sent since is still unanswered. */
/** When, by the server's clock, the state shown was made. */
let takenAt = 0;

function adopt(state: State, now: number) {
  if (inFlight > 0 || cameLate(now, takenAt)) return;
  takenAt = now;
  setServerTime(now);
  publish({ state, now, events: view?.events ?? [], features, notices: view?.notices ?? [], away: view?.away ?? null });
}

/** Signed out: the channel closes and the clock stops. The last view stays until the next sign-in
 *  replaces it, so nothing still drawn reads an empty game. */
export function stop() {
  box.drop();
  live?.close();
  live = null;
  stopClock();
}

/** The server's notices read again (session 330): they were read once as the page loaded, so what came while its
 *  channel was down (a siege, a cheer, a climb, while a phone slept or a deploy restarted the server) never
 *  reached the bell, nor the recap's lines for them, until the page was loaded again. */
async function renotice() {
  const n = await api.notices().catch(() => null);
  if (view && Array.isArray(n?.notices)) publish({ ...view, notices: rereadNotices(n.notices, view.notices) });
}

async function resync() {
  if (sessionStore.get().phase !== 'playing') return;
  if (returning) void renotice();
  try {
    const g = await api.game();
    adopt(g.state, g.now);
    setBanner(g.banner ?? null);
    setConnected(true);
    // Back to a tab left open (session 330): the recap came only with a page loaded afresh, so the usual way
    // back to an idle game on a desktop told nothing of the night. Not for a glance at another tab.
    if (returning && view && g.away) publish({ ...view, away: g.away });
    returning = false;
  } catch (err) {
    if (!handled(err) && err instanceof ApiError && err.code === 'offline') setConnected(false);
  }
}

// While the server cannot be reached, the page tries again every few seconds, and at once when the
// device says it is back online, one read at a time (session 287: an ask may wait half a minute before it is
// given up, and six stood waiting on a dead connection).
let retrying: (() => void) | null = null;
onConnection((up) => {
  if (up) retrying?.();
  if (up) retrying = null;
  // Back: what could not get through is sent, in order, before anything else.
  if (up) void box.flush();
  else retrying ??= keepTrying(resync);
});

/** Loads the save with the features the server has switched on, and opens the live channel. */
export async function start(flags: Record<string, boolean>): Promise<void> {
  features = FEATURES.filter((f) => flags[f.id]);
  engine = createEngine(actionRegistry(features, () => true));
  inFlight = 0;
  takenAt = 0;
  // A game begun afresh is a player here: a return left untold by a session ended under it is forgotten.
  returning = false;
  shownAt = Date.now();
  const [g, n] = await Promise.all([api.game(), api.notices().catch(() => ({ notices: [] }))]);
  view = null;
  adopt(g.state, g.now);
  setBanner(g.banner ?? null);
  publish({ ...view!, notices: n.notices, away: g.away ?? null });
  live?.close();
  live = openLive({
    state: (state, now) => adopt(state, now),
    events: (events) => {
      if (!view) return;
      // What only the server makes joins this page's own events for their moments (`told.ts`).
      const told = toldOf(events);
      publish({
        ...view,
        notices: keptNotices(events, view.notices),
        ...(told.length ? { events: [...view.events, ...told].slice(-50) } : {}),
      });
      // A gift waits in the save as the server tells it: the page reads the game again to show it.
      if (events.some((e) => e.type === 'giftCame')) void resync();
    },
    mail: setUnreadMail,
    banner: setBanner,
    renamed,
    signedOut: (why) => signedOut(why ?? bounceOf('notSignedIn', sessionStore.get().phase)),
    reopened: () => {
      void resync();
      void renotice();
      void refreshMail();
      void askName();
    },
  });
  void refreshMail();
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) shownAt = Date.now();
    else {
      shown();
      void resync();
    }
  });
}

/** Sends a change, retrying with the same request id when the connection drops so it acts once, and keeping it
 *  to send again once the server answers (`outbox.ts`, session 274). Resolves to null when it was refused or let go. */
const box = outbox({
  connected: setConnected,
  handled,
  now: () => Date.now(),
  pause: (ms) => new Promise((r) => setTimeout(r, ms)),
});
const send = <T>(go: () => Promise<T>): Promise<T | null> => box.send(go);

/** The answers canStart gave for one save. */
/** A second press of the same thing within this long is a double tap, not a second press. */
const DOUBLE_TAP_MS = 450;
let lastPress = { key: '', at: 0 };

let tried: { state: unknown; answers: Map<string, boolean> } = { state: null, answers: new Map() };

export const game = {
  get: (): GameView => view!,
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  /** Shows the command's effect at once and sends it; the server's answer then replaces the guess. */
  command: (cmd: Command): CommandResult => {
    if (!view) return { ok: false, reason: { code: 'unavailable' } };
    // A press is the player here (a page shown with nothing moving keeps no clock to say so).
    shownAt = Date.now();
    const now = clock();
    const out = engine.command(view.state, now, cmd, seeded(view.state.seed));
    publish({ ...view, state: out.state, now, events: [...view.events, ...out.events].slice(-50) });
    const id = requestId();
    inFlight++;
    void send(() => api.command(id, cmd)).then((r) => {
      inFlight = Math.max(0, inFlight - 1);
      // Refused or unreachable: the guess may be wrong, so read the save afresh.
      if (r) adopt(r.state, r.now);
      else void resync();
    });
    return out.result;
  },
  /** Closes the recap: the page counts it as being back (the fire lights), and the recap's events
   *  reach the notices tray as the server writes them. */
  collect: () => {
    if (!view) return;
    publish({ ...view, away: null });
    game.command({ type: 'stoke' });
  },
  /** Whether the engine would start this action on this lane now: tried on a copy of the save, remembered
   *  for that save (the lanes ask each frame), so a stopped lane can offer to start again (session 89). */
  canStart: (lane: LaneId, action: ActionRef): boolean => {
    if (!view) return false;
    if (tried.state !== view.state) tried = { state: view.state, answers: new Map() };
    const key = `${lane}|${action.feature}:${action.id}`;
    let ok = tried.answers.get(key);
    if (ok === undefined) {
      ok = engine.command(view.state, clock(), { type: 'start', lane, action }, seeded(view.state.seed)).result.ok;
      tried.answers.set(key, ok);
    }
    return ok;
  },
  /** Runs a feature's own route (claim a goal): shown at once, then sent like a command. */
  act: (feature: string, route: string, input: unknown): Json | null => {
    const def = features.find((f) => f.id === feature)?.routes[route];
    if (!view || !def) return null;
    const now = clock();
    // The same press again within a double tap is one press (session 156: Buy 10 tapped twice bought
    // twenty, Use spent two Rare finds); the page's own refreshes are never pressed.
    const key = JSON.stringify([feature, route, input]);
    if (!def.passive && lastPress.key === key && Date.now() - lastPress.at < DOUBLE_TAP_MS) return null;
    if (!def.passive) lastPress = { key, at: (shownAt = Date.now()) };
    // As the server runs it: a route the page sends by itself does not light the fire (session 147).
    const arrived = def.passive
      ? engine.advance(view.state, Math.max(now, view.state.clock), seeded(view.state.seed))
      : engine.input(view.state, now, seeded(view.state.seed));
    const ran = def.run(arrived.state, input, now);
    const events = [...view.events, ...arrived.events, ...(ran.events ?? [])].slice(-50);
    publish({ ...view, state: ran.state, now, events });
    const id = requestId();
    inFlight++;
    void send(() => api.feature(feature, route, id, input)).then((r) => {
      inFlight = Math.max(0, inFlight - 1);
      if (r) adopt(r.state, r.now);
      else void resync();
    });
    return ran.result;
  },
};
