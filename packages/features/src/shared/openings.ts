// Systems opened over the first days (session 305, the fun plan of 30 November). A newcomer nine minutes in
// had Castle Clash, the realm's boss, bounties, the pedlar, the week's contract and a season all waiting on
// the Hearth, so none of them was a story and the first week had nothing new left to bring. Each now opens at
// a total level (a goal opens a door, never a timer: the brief's first pillar), with a banner saying what it
// is, said once (the save keeps which were said). Castle Clash keeps its own door at total level 30 (the
// owner's call, session 167). A save read before this session has every system open to it marked as said, so
// nobody already playing hears of what they already know.
import { t } from '@idle-clash/content';
import type { EventOf, GameEvent, State } from '@idle-clash/kernel';
import { z } from 'zod';
import { partReader } from './part.ts';
import { totalLevel } from './standing.ts';

export const OPENINGS = [
  {
    id: 'contract',
    level: 50,
    icon: 'supply-cache',
    href: '/',
    name: 'opening.contract',
    title: 'opened.contract.title',
    body: 'opened.contract.body',
  },
  {
    id: 'pedlar',
    level: 60,
    icon: 'birds-nest',
    href: '/?panel=pedlar',
    name: 'opening.pedlar',
    title: 'opened.pedlar.title',
    body: 'opened.pedlar.body',
  },
  {
    id: 'bounties',
    level: 80,
    icon: 'goblin-slinger',
    href: '/combat',
    name: 'opening.bounties',
    title: 'opened.bounties.title',
    body: 'opened.bounties.body',
  },
  {
    id: 'realm',
    level: 100,
    icon: 'barrow-king',
    href: '/combat/expeditions',
    name: 'opening.realm',
    title: 'opened.realm.title',
    body: 'opened.realm.body',
  },
] as const;
export type OpeningId = (typeof OPENINGS)[number]['id'];

export const openingLevel = (id: OpeningId): number => OPENINGS.find((o) => o.id === id)!.level;

/** Whether a system is open to the player: their total level has reached its door. */
export const isOpen = (state: State, id: OpeningId): boolean => totalLevel(state) >= openingLevel(id);

const OpeningsState = z.object({ said: z.array(z.enum(OPENINGS.map((o) => o.id))).max(OPENINGS.length) }).strict();
const readOpenings = partReader('openings', OpeningsState, { said: [] });

/** Systems open but not yet said. A save without the part has them all said (nothing to tell of). */
export function unsaid(state: State): OpeningId[] {
  if (!Object.hasOwn(state.features, 'openings')) return [];
  const said = new Set(readOpenings(state).said);
  return OPENINGS.filter((o) => !said.has(o.id) && isOpen(state, o.id)).map((o) => o.id);
}

/** Whether the part is yet to be written: a save from before this session, or a newcomer's first visit. */
export const openingsUnread = (state: State): boolean => !Object.hasOwn(state.features, 'openings');

/** Marks what is open as said: silently for a save first read (already playing, or a newcomer with nothing
 *  open), else with the event that says each. */
export function sayOpenings(state: State, at: number): GameEvent[] {
  const first = openingsUnread(state);
  const due = first ? [] : unsaid(state);
  const open = OPENINGS.filter((o) => isOpen(state, o.id)).map((o) => o.id);
  if (!first && !due.length) return [];
  state.features.openings = { said: open };
  return due.map((what) => ({ type: 'opened', at, what }));
}

/** What an opening says: its title, one sentence, its picture and where it leads. */
export function openedWords(e: EventOf<'opened'>): { title: string; body: string; icon: string; href: string } {
  const o = OPENINGS.find((x) => x.id === e.what) ?? OPENINGS[0];
  return { title: t(o.title), body: t(o.body), icon: o.icon, href: o.href };
}
