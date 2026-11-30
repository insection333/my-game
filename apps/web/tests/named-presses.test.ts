// Session 314: a boss's challenge offered Lower and Raise on each of six boss rows, beside every relic's Raise on
// the same tab, so a screen reader moving from press to press heard "Raise" twenty times for two different things;
// each now carries the boss it changes, as Not next carries its action (session 240).
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Challenge } from '../src/pages/ExpeditionSide.tsx';

describe("a boss's challenge, said to a screen reader", () => {
  it('names the boss on Lower and Raise', () => {
    const html = renderToStaticMarkup(
      createElement(Challenge, {
        boss: 'troll-chief',
        name: 'The Troll-chief of the hill',
        c: { level: 'Challenge 2 of 10', note: 'Health +50%.', up: 3, down: 1 },
        busy: false,
      }),
    );
    expect(html).toContain('aria-label="Raise the challenge of The Troll-chief of the hill"');
    expect(html).toContain('aria-label="Lower the challenge of The Troll-chief of the hill"');
  });
});
