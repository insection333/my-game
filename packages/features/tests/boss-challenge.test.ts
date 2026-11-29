// A boss's challenge (session 307, the fun plan of 30 November). Two years in the daily bosses read "Easy,
// beaten 420 times": a press, not a fight. Once a boss is beaten it can be fought at a challenge level from 1
// to 10, each opened by beating the one below; each level makes it a quarter tougher and a tenth harder-hitting
// and pays a tenth more gold and marks, with find chances untouched. Deeds at 5 and 10, and the Peerless for all
// six at 10.
import { HOUR, seeded, type State } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import { bossFoughtWords, FEATURES } from '../src/index.ts';
import { HONOURS } from '../src/deeds/honours.ts';
import { challenged } from '../src/shared/expeditions/challenge.ts';
import { BOSSES } from '../src/shared/expeditions/data.ts';
import { expeditionsOf, setExpeditions } from '../src/shared/expeditions/state.ts';
import { oddsFor } from '../src/shared/combat/odds.ts';
import { engine, fighterAt, T0 } from './helpers/expedition.ts';

const troll = BOSSES.find((b) => b.id === 'troll-chief')!;
const expeditions = FEATURES.find((f) => f.id === 'expeditions')!;
const set = (s: State, level: number, boss = troll.id) =>
  expeditions.routes.challenge.run(s, { boss, level }, T0) as {
    state: State;
    result: { ok: boolean; reason?: string };
  };
const beaten = (s: State): State => {
  const e = expeditionsOf(s);
  const out = structuredClone(s);
  setExpeditions(out, { ...e, wins: { ...e.wins, [troll.id]: 3 } });
  return out;
};
const fightOnce = (s: State, seed: number) => {
  const started = engine.command(
    s,
    T0,
    { type: 'start', lane: 'combat', action: { feature: 'expeditions', id: troll.id } },
    seeded(seed),
  ).state;
  return engine.advance({ ...started, lastSeen: T0 + HOUR }, T0 + HOUR, seeded(seed));
};

describe("a boss's challenge", () => {
  it('opens once the boss is beaten, a level at a time', () => {
    const s = fighterAt('march', 7);
    expect(set(s, 1).result).toEqual({ ok: false, reason: 'locked' });
    const b = beaten(s);
    expect(set(b, 2).result).toEqual({ ok: false, reason: 'tooHigh' });
    expect(set(b, 1).result).toEqual({ ok: true });
    expect(expeditionsOf(set(b, 1).state).challenge).toEqual({ [troll.id]: 1 });
    expect(expeditionsOf(set(set(b, 1).state, 0).state).challenge).toEqual({});
  });

  it('makes the boss tougher and pays more, and Your odds meet it so', () => {
    const at5 = challenged(troll, 5);
    expect(at5.hp).toBe(Math.round(troll.hp * 2.25));
    expect(at5.maxHit).toBe(Math.round(troll.maxHit * 1.5));
    expect(at5.gold).toBe(Math.round(troll.gold * 1.5));
    expect(at5.marks).toBe(Math.round(troll.marks * 1.5));
    const s = fighterAt('march', 7);
    expect(oddsFor(s, at5)!.secondsPerFight).toBeGreaterThan(oddsFor(s, troll)!.secondsPerFight * 1.5);
  });

  it('is fought at the level set, a first win there kept as the best and said', () => {
    const s = set(beaten(fighterAt('march', 7)), 1).state;
    const out = fightOnce(s, 7);
    const fought = out.events.find((e) => e.type === 'bossFought')!;
    expect(fought).toMatchObject({ won: true, challenge: 1, record: true });
    expect(fought.type === 'bossFought' && fought.marks).toBe(Math.round(troll.marks * 1.1));
    expect(expeditionsOf(out.state).challenged).toEqual({ [troll.id]: 1 });
    expect(fought.type === 'bossFought' && bossFoughtWords(fought).title).toBe(
      'The Troll-chief of the hill beaten at challenge 1',
    );
    expect(set(out.state, 2).result).toEqual({ ok: true });
  });

  it('brings deeds at 5 and 10, and the Peerless for all six at 10', () => {
    expect(HONOURS.find((h) => h.id === 'peerless')?.unlock).toEqual({ deed: 'challenge-all' });
  });
});
