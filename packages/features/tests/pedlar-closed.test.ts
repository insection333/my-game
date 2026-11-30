// Session 314: the pedlar comes at total level 60 (session 305), yet his sheet opened by its address before then
// said he "wants nothing you have yet: find, gather past a tier and cook, and come back", and that his wants
// change at the day's turn, as though he stood there wanting nothing; it now says when he comes.
import { newState } from '@idle-clash/kernel';
import { describe, expect, it } from 'vitest';
import '../src/index.ts';
import { pedlarView } from '../src/pedlar/view.ts';

const T0 = Date.UTC(2026, 11, 2, 9);

describe("the pedlar's sheet before he comes", () => {
  it('says the total level he comes at, and nothing of wants', () => {
    const v = pedlarView(newState(1, T0), T0);
    expect(v.closed).toMatch(/total level 60/);
    expect(v.lots).toEqual([]);
  });
});
