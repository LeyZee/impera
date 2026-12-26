import type { FanCardValue } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { newestOf } from './card';

const value = (observedAt: string): FanCardValue => ({
  items: ['Lyon'],
  source: 'declared',
  observedAt,
  notedBy: null,
  notedByName: null,
  sourceMessageId: null,
  sourceQuote: null,
});

describe('newestOf (ADR 0086 § 10)', () => {
  it('finds the newest value of the card, none for an empty one', () => {
    expect(newestOf([])).toBeNull();
    expect(
      newestOf([
        { field: 'age', current: value('2026-11-05T18:00:00Z'), toCheck: [] },
        { field: 'job', current: value('2026-11-07T18:00:00.000Z'), toCheck: [] },
        { field: 'location', current: null, toCheck: [] },
      ]),
    ).toBe('2026-11-07T18:00:00.000Z');
  });
});
