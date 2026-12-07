// Session 330: the features the server has on were read once as the page loaded. The owner's switch for a feature
// gone wrong takes a restart, which every open page meets by reconnecting, yet the page kept the features it
// loaded with: it went on offering the feature (its presses refused without a word) for as long as the tab stood
// open. A page whose features differ from the server's, heard as its channel reopens, now loads afresh as a page
// of an older build does: when next hidden, or as it next moves to another page.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { newState } from '@idle-clash/kernel';

const T = Date.now();
let flags: Record<string, boolean> = { woodcutting: true, mining: true };
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const sockets: { onopen: (() => void) | null; onclose: unknown }[] = [];

beforeAll(() => {
  vi.stubGlobal('location', { protocol: 'https:', host: 'idleclash.com', reload: () => undefined });
  vi.stubGlobal('document', {
    hidden: false,
    visibilityState: 'visible',
    addEventListener: () => undefined,
    querySelectorAll: () => [],
  });
  vi.stubGlobal('window', { addEventListener: () => undefined, removeEventListener: () => undefined });
  vi.stubGlobal(
    'WebSocket',
    class {
      onmessage = null;
      onopen = null;
      onclose = null;
      constructor() {
        sockets.push(this);
      }
      close() {}
    },
  );
  vi.stubGlobal('fetch', (path: string) => {
    if (path === '/api/me')
      return Promise.resolve(json({ player: { id: 'p1', name: 'Rowan' }, flags, email: { enabled: false } }));
    if (path === '/api/game') return Promise.resolve(json({ state: newState(7, T), now: T }));
    if (path === '/api/notices') return Promise.resolve(json({ notices: [] }));
    if (path.startsWith('/api/mail')) return Promise.resolve(json({ unread: 0, letters: [] }));
    return Promise.resolve(json({}));
  });
});
afterAll(() => vi.unstubAllGlobals());

const reopen = async () => {
  const socket = sockets.at(-1)!;
  socket.onopen!();
  (socket as unknown as { onclose: (e: { code: number }) => void }).onclose({ code: 1006 });
  await new Promise((r) => setTimeout(r, 1_600));
  sockets.at(-1)!.onopen!();
  await new Promise((r) => setTimeout(r, 50));
};

describe('a feature switched off while a page is open', () => {
  it('has the page load afresh, as a page of an older build does', async () => {
    const { boot } = await import('../src/game/session.ts');
    const { staleBuild } = await import('../src/deploys.ts');
    await boot();
    // A restart with the same features: nothing to load afresh for.
    await reopen();
    expect(staleBuild()).toBe(false);
    // The owner switched Mining off: the page is stale, and loads afresh at its next page or when hidden.
    flags = { woodcutting: true, mining: false };
    await reopen();
    expect(staleBuild()).toBe(true);
  }, 15_000);
});
