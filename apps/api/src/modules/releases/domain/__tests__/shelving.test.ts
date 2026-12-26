import { describe, expect, it } from 'vitest';

import { shelfNameOf } from '../shelving';

describe('the names in her vault at Reveal (ADR 0205, « rangement »)', () => {
  it('says the day, the release and the place, and sorts in that order', () => {
    const release = { day: '2026-11-21', title: 'le pull  bleu · suite ' };
    expect(shelfNameOf(release, 3, 'image')).toBe('2026-11-21 · le pull bleu suite · 03 photo');
    const names = [1, 2, 10].map((place) => shelfNameOf(release, place, 'video'));
    expect([...names].sort()).toEqual(names);
  });
});
