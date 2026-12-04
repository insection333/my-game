// Changes the server has not heard (session 274). Every merged session deploys, and the server restarts; a press
// made in those seconds was shown done, retried for three and a half seconds, then dropped, and undone without a
// word when the page next read the save. Each change that could not get through now waits, with its own request
// id (so it acts once), and is sent again in order when the server answers again; a press made meanwhile waits
// behind it, so the order the player pressed in is kept, as does a press made while the one before is still on its way
// (session 328). A change left unsent for ten minutes is let go.
import { ApiError } from '../api.ts';
import { holdReloadWhile, reloadIfWaiting } from '../deploys.ts';

/** How long a change that could not get through is kept to send again. */
export const KEEP_UNSENT_MS = 10 * 60_000;

export interface Outbox {
  /** Sends a change: its answer, or null when it was refused or let go. */
  send<T>(go: () => Promise<T>): Promise<T | null>;
  /** Sends what waits, in order; called when the server answers again. */
  flush(): Promise<void>;
  /** Lets go of everything waiting (signed out). */
  drop(): void;
  readonly waiting: number;
}

interface Deps {
  connected: (up: boolean) => void;
  /** Whether the error was dealt with (signed out, banned): nothing more to do. */
  handled: (err: unknown) => boolean;
  now: () => number;
  pause: (ms: number) => Promise<void>;
}

const unreachable = (err: unknown) => err instanceof ApiError && err.code === 'offline';

export function outbox(deps: Deps): Outbox {
  let queue: { go: () => Promise<unknown>; done: (r: unknown) => void; at: number }[] = [];
  let running: Promise<void> | null = null;
  let again = false;
  // A page of an older build waits for its changes to be sent before it loads the new one (session 292): the
  // first answer of a server restarted for a deploy names the new build, and a page out of sight loaded it at
  // once, losing every change still waiting behind the first.
  holdReloadWhile(() => queue.length > 0);
  const wait = <T>(go: () => Promise<T>) =>
    new Promise<T | null>((done) => queue.push({ go, done: done as (r: unknown) => void, at: deps.now() }));

  /** Takes a change out of the line by itself (session 329: signing out lets go of the line while a press is still
   *  on its way, and taking off the line's first, by then a press made since, lost that press unsent). */
  const letGo = (w: (typeof queue)[number]) => {
    const i = queue.indexOf(w);
    if (i >= 0) queue.splice(i, 1);
  };

  /** Sends what waits, in order, until it is all sent or the server is out of reach again (said unless quiet:
   *  the first tries again come before "Reconnecting"). */
  async function drain(quiet = false) {
    while (queue.length) {
      const w = queue[0];
      if (deps.now() - w.at > KEEP_UNSENT_MS) {
        letGo(w);
        w.done(null);
        continue;
      }
      try {
        const answer = await w.go();
        letGo(w);
        deps.connected(true);
        w.done(answer);
      } catch (err) {
        if (unreachable(err)) {
          if (!quiet) deps.connected(false);
          return;
        }
        letGo(w);
        deps.handled(err);
        w.done(null);
      }
    }
  }

  function flush(quiet = false): Promise<void> {
    // Asked again while sending (the server came back mid-way): runs once more when this one ends.
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        await drain(quiet);
      } while (again);
      if (!queue.length) reloadIfWaiting();
    })().finally(() => (running = null));
    return running;
  }

  /** Two more quick tries after a pause each, then the server is said to be out of reach. */
  async function retry() {
    for (let attempt = 0; attempt < 2 && queue.length; attempt++) {
      await deps.pause(500 * 2 ** attempt);
      await flush(true);
    }
    if (queue.length) deps.connected(false);
  }

  return {
    get waiting() {
      return queue.length;
    },
    send<T>(go: () => Promise<T>): Promise<T | null> {
      // Every change goes out in line, only once the one before it is answered (session 328: a press made while
      // the one before was on its way went out beside it, and the two could reach the server either way round).
      // A first that cannot get through is tried again quietly before the server is said out of reach; behind
      // others it waits its turn (session 321: it takes its place in line at once).
      const fresh = !queue.length && !running;
      const after = wait(go);
      if (fresh) void flush(true).then(() => (queue.length ? retry() : undefined));
      else void flush();
      return after;
    },
    flush: () => flush(),
    drop() {
      const all = queue;
      queue = [];
      for (const w of all) w.done(null);
    },
  };
}
