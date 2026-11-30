// The tray's notices (session 46): a siege or a spy against you names the lord behind it, whose profile
// card the notice offers; notices about anything else name no one.
import type { GameEvent } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import '../../../packages/content/src/index.ts';
import { noticesOf } from '../src/pages/notices.ts';

const T = Date.UTC(2026, 10, 8, 9);

describe('a notice', () => {
  it('names the lord behind a siege or a spy against you, and no one otherwise', () => {
    const notices: GameEvent[] = [
      { type: 'castleBesieged', at: T, foe: 'Keeper', outcome: 'graze', lost: 120, marks: 3 },
      { type: 'castleSpyCaught', at: T + 1, foe: 'Ashgrove', marks: 2 },
      { type: 'castleTempered', at: T + 2, relic: 'war-horn', tempers: 3, masterstroke: false },
    ];
    const list = noticesOf({ notices, events: [] });
    expect(list.map((n) => n.who)).toEqual([undefined, 'Ashgrove', 'Keeper']);
  });

  it('reads deeds done together as one line, in the order done', () => {
    const deed = (at: number, name: string): GameEvent => ({
      type: 'deedDone',
      at,
      deed: name,
      name,
      icon: null,
      tier: 'easy',
      points: 5,
    });
    const notices = [
      deed(T, 'A castle raised'),
      deed(T + 1, 'Castle 10'),
      deed(T + 2, 'Tempered +3'),
      deed(T - 5 * 60_000, 'Pine 10'),
    ];
    const list = noticesOf({ notices, events: [] });
    expect(list.map((n) => n.text)).toEqual([
      'Deeds done: A castle raised, Castle 10 and Tempered +3',
      'Deed done: Pine 10',
    ]);
  });

  it('says a climb on the hiscores, and leads to that ladder', () => {
    const notices: GameEvent[] = [
      { type: 'rankUp', at: T, skill: 'fishing', place: 9, band: 10 },
      { type: 'rankUp', at: T + 1, skill: 'total', place: 3, band: 3 },
    ];
    expect(noticesOf({ notices, events: [] }).map((n) => [n.text, n.href, n.icon])).toEqual([
      ['3rd on the hiscores by total level. Into the top three.', '/hiscores', null],
      ['9th on the Fishing hiscores. Into the top ten.', '/hiscores?skill=fishing', 'fishing'],
    ]);
  });

  // Session 58: the page records deeds at once and the server again, each at its own clock's time.
  it('names a deed once, though the page and the server each said it', () => {
    const deed = (at: number): GameEvent => ({
      type: 'deedDone',
      at,
      deed: 'castle-10',
      name: 'Castle 10',
      icon: null,
      tier: 'easy',
      points: 5,
    });
    const goal = (at: number): GameEvent => ({ type: 'goalDone', at, goal: 'daily', name: 'Earn 900 Mining XP today' });
    const lines = noticesOf({ notices: [deed(T), goal(T + 2_000)], events: [deed(T + 400), goal(T + 2_300)] });
    expect(lines.map((n) => n.text)).toEqual(['Goal done: Earn 900 Mining XP today', 'Deed done: Castle 10']);
  });

  // Session 258: the Hearth's Today listed a season's opening twice, made by the page's goals and the server's.
  it('names a season opened once, though the page and the server each said it', () => {
    const opened = (at: number): GameEvent => ({ type: 'seasonOpened', at, number: 1, twist: 'greenwood', last: 0 });
    const lines = noticesOf({ notices: [opened(T)], events: [opened(T + 900)] });
    expect(lines).toHaveLength(1);
  });

  // Session 311: a system the total level opens (session 305) is said by the same two goals, and was listed twice.
  it('names a system opened once, though the page and the server each said it', () => {
    const opened = (at: number): GameEvent => ({ type: 'opened', at, what: 'pedlar' });
    const lines = noticesOf({ notices: [opened(T)], events: [opened(T + 900)] });
    expect(lines).toHaveLength(1);
  });
});

// Session 68: deeds done together read as one line, pictured by the best of them (as their moment leads
// with it), not by whichever came last.
describe('deeds done together', () => {
  it("are pictured by the highest tier's medallion", () => {
    const deed = (at: number, name: string, tier: string, mark: string): GameEvent => ({
      type: 'deedDone',
      at,
      deed: name,
      name,
      icon: null,
      tier,
      points: 5,
      mark,
    });
    const [line] = noticesOf({
      notices: [
        deed(T, 'A castle raised', 'easy', '1'),
        deed(T + 1, 'Mining 99', 'master', '99'),
        deed(T + 2, 'Tempered +3', 'hard', '+3'),
      ],
      events: [],
    });
    expect(line.deeds).toHaveLength(3);
    expect(line.medal).toEqual({ tier: 'master', mark: '99' });
  });

  // Session 150: a newcomer back from eight hours found twenty deeds done at once as one line of twenty
  // names on Today and in the tray, a wall of words over their goals on a phone. Past four, the line leads
  // with the best deed, names two more in the order done, and counts the rest.
  it('names the best and two more of many deeds done together, and counts the rest', () => {
    const deed = (at: number, name: string, tier = 'easy'): GameEvent => ({
      type: 'deedDone',
      at,
      deed: name,
      name,
      icon: null,
      tier,
      points: 5,
    });
    const names = Array.from({ length: 19 }, (_, i) => `Deed ${i + 1}`);
    const notices = [...names.map((n, i) => deed(T + i, n)), deed(T + 19, 'Hollow rat slayer III', 'elite')];
    const [line] = noticesOf({ notices, events: [] });
    expect(line.text).toBe('Deeds done: Hollow rat slayer III, Deed 1, Deed 2 and 17 more');
    expect(line.deeds).toHaveLength(20);
  });
});
