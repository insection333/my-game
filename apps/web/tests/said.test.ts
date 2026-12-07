// Session 330: the region the page says its lines through kept its last words for good. Played on the real
// server through a restart, "Reconnecting. Your lanes keep working." still stood in the page's text a minute
// after the server was back: unseen, but in the reading order of a screen reader moving through the page, as
// "Sent. Thank you." stood long after a letter. Words said are let go after a while.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEPT_MS, speaker } from '../src/said.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the region lines are said through', () => {
  it('says the words, then lets them go', () => {
    const region = { textContent: '' as string | null };
    const say = speaker(region);
    say('Reconnecting. Your lanes keep working.');
    vi.advanceTimersByTime(60);
    expect(region.textContent).toBe('Reconnecting. Your lanes keep working.');
    vi.advanceTimersByTime(KEPT_MS);
    expect(region.textContent).toBe('');
  });

  it('keeps words said later for their own time', () => {
    const region = { textContent: '' as string | null };
    const say = speaker(region);
    say('Not enough gold.');
    vi.advanceTimersByTime(KEPT_MS - 1_000);
    say('Sent. Thank you.');
    vi.advanceTimersByTime(2_000);
    expect(region.textContent).toBe('Sent. Thank you.');
    vi.advanceTimersByTime(KEPT_MS);
    expect(region.textContent).toBe('');
  });
});
