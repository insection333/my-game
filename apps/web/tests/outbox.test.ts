// A press while the server restarts (session 274). Every merged session deploys; a press made in those seconds
// was retried for three and a half seconds, dropped, and undone without a word at the next read of the save,
// and a gateway's 502 was not even taken for the server out of reach.
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api.ts';
import { KEEP_UNSENT_MS, outbox } from '../src/game/outbox.ts';

const down = () => new ApiError(502, null);
function box() {
  const ups: boolean[] = [];
  let now = 0;
  const b = outbox({
    connected: (up) => ups.push(up),
    handled: () => false,
    now: () => now,
    pause: () => Promise.resolve(),
  });
  return { b, ups, at: (t: number) => (now = t) };
}

describe('a change the server could not hear', () => {
  it('takes a gateway answer for the server out of reach', () => {
    expect(new ApiError(502, null).code).toBe('offline');
    expect(new ApiError(504, null).code).toBe('offline');
    expect(new ApiError(500, null).code).toBe('serverError');
  });

  it('waits, and is sent again in order once the server answers, a later press behind it', async () => {
    const { b, ups } = box();
    let up = false;
    const sent: string[] = [];
    const go = (name: string) => () => (up ? Promise.resolve((sent.push(name), name)) : Promise.reject(down()));
    const first = b.send(go('start'));
    await new Promise((r) => setTimeout(r, 0));
    expect(b.waiting).toBe(1);
    expect(ups).toContain(false);
    const second = b.send(go('next'));
    expect(b.waiting).toBe(2);
    up = true;
    await b.flush();
    expect(await first).toBe('start');
    expect(await second).toBe('next');
    expect(sent).toEqual(['start', 'next']);
    expect(b.waiting).toBe(0);
  });

  it('lets go of a change left unsent too long, and of all on signing out', async () => {
    const { b, at } = box();
    const stale = b.send(() => Promise.reject(down()));
    await new Promise((r) => setTimeout(r, 0));
    at(KEEP_UNSENT_MS + 1);
    await b.flush();
    expect(await stale).toBeNull();
    const kept = b.send(() => Promise.reject(down()));
    await new Promise((r) => setTimeout(r, 0));
    b.drop();
    expect(await kept).toBeNull();
    expect(b.waiting).toBe(0);
  });
});

// Session 321: a press that could not get through was tried again after a pause, out of the line, so a press
// made in that pause, as the server came back, went ahead of it: Next landed before the Start it followed.
describe('a press made while an earlier one is tried again', () => {
  it('waits behind it', async () => {
    let release = () => undefined as void;
    const paused = new Promise<void>((r) => (release = r));
    const b = outbox({ connected: () => undefined, handled: () => false, now: () => 0, pause: () => paused });
    let up = false;
    const sent: string[] = [];
    const go = (name: string) => () => (up ? Promise.resolve((sent.push(name), name)) : Promise.reject(down()));
    const first = b.send(go('start'));
    await new Promise((r) => setTimeout(r, 0));
    up = true;
    const second = b.send(go('next'));
    release();
    expect(await first).toBe('start');
    expect(await second).toBe('next');
    expect(sent).toEqual(['start', 'next']);
  });

  // Session 328: a press made while the one before it was still on its way went out beside it, so the two could
  // reach the server either way round (a slow first request, or two connections), and a Start then a Next were
  // run as a Next then a Start; a change now goes out only once the one before it is answered.
  it('sends a press only once the one before it is answered', async () => {
    const { b } = box();
    const sent: string[] = [];
    let answer: (v: string) => void = () => {};
    const first = b.send(() => (sent.push('start'), new Promise<string>((r) => (answer = r))));
    const second = b.send(() => (sent.push('next'), Promise.resolve('next')));
    await new Promise((r) => setTimeout(r, 0));
    expect(sent).toEqual(['start']);
    answer('start');
    expect(await first).toBe('start');
    expect(await second).toBe('next');
    expect(sent).toEqual(['start', 'next']);
  });

  // Session 329: the line keeps a press on its way at its head (session 328), and signing out lets go of the
  // line while that press is still out; when its answer came, the line's first was taken off, which was by then
  // a press made after signing in again, so it was never sent and never answered.
  it('sends a press made after signing out, while one from before is still on its way', async () => {
    const { b } = box();
    const sent: string[] = [];
    let answer: (v: string) => void = () => {};
    const before = b.send(() => (sent.push('before'), new Promise<string>((r) => (answer = r))));
    await new Promise((r) => setTimeout(r, 0));
    b.drop();
    expect(await before).toBeNull();
    const after = b.send(() => (sent.push('after'), Promise.resolve('after')));
    answer('before');
    expect(await after).toBe('after');
    expect(sent).toEqual(['before', 'after']);
    expect(b.waiting).toBe(0);
  });
});
