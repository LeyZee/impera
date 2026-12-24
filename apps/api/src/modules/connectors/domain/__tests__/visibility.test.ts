import { describe, expect, it } from 'vitest';

import { visibilityBonus, visibilityDays } from '../visibility';

/** Reveal's own public rule (docs/reference/reveal-platform-guide.md, F85). */
describe('what the platform gives for the fans she brings (ADR 0207 § 5)', () => {
  it.each([
    [0, 0, 10, 10],
    [9, 0, 1, 10],
    [10, 10, 10, 20],
    [49, 40, 1, 50],
  ])('%i fans: +%i %%, %i more for +%i %%', (fans, percent, fansToNext, nextPercent) => {
    expect(visibilityBonus('reveal', fans)).toEqual({
      percent,
      maxPercent: 50,
      fansToNext,
      nextPercent,
      fansForMax: 50,
    });
  });

  it('stops at its top, and exists only where the platform has it', () => {
    expect(visibilityBonus('reveal', 700)).toMatchObject({
      percent: 50,
      fansToNext: null,
      nextPercent: null,
    });
    expect(visibilityBonus('instagram', 700)).toBeNull();
    expect(visibilityDays('instagram')).toBeNull();
  });
});
