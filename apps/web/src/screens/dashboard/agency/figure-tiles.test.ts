import { describe, expect, it } from 'vitest';

import { revenueTile, shareTiles } from './figure-tiles';
import { AGENCY_WEEK } from './fixture';

describe('the figures of the strip', () => {
  it('says every amount to the euro, never one with its cents beside one without', () => {
    const insights = {
      ...AGENCY_WEEK,
      totals: {
        ...AGENCY_WEEK.totals,
        current: {
          ...AGENCY_WEEK.totals.current,
          revenueMinor: 216_400,
          creatorMinor: 90_183,
          agencyMinor: 54_100,
        },
      },
    };
    const values = [revenueTile(insights), ...shareTiles(insights, 'Sa part').slice(0, 2)].map(
      (tile) => tile.value,
    );
    expect(values).toEqual(['2\u00a0164\u00a0€', '902\u00a0€', '541\u00a0€']);
  });
});
