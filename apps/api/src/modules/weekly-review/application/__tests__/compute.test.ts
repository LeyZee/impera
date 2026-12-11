import { CreatorIdSchema, newId, UserIdSchema, type StockCategory } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { computeReview, type WeeklyReviewSources } from '../compute';

// Invented creators and figures (ADR 0010).
const NORA = newId(CreatorIdSchema);
const OWNER = newId(UserIdSchema);
const category = (status: StockCategory['status']): StockCategory => ({
  category: 'feed_video',
  platform: 'reveal',
  mode: 'days',
  unit: 'file',
  stockUnits: 3,
  stockMedia: 3,
  scheduledUnits: 0,
  outUnits7: 4,
  perWeek: 7,
  daysAhead: 3,
  target: 9,
  lacking: 6,
  status,
});

const sources = (over: Partial<WeeklyReviewSources> = {}): WeeklyReviewSources => ({
  creatorIds: () => Promise.resolve([NORA]),
  sales: () => Promise.resolve(null),
  objective: () => Promise.resolve({ objectiveMinor: null }),
  buyers: () => Promise.reject(new Error('not asked without bounds')),
  lyah: () => Promise.resolve(null),
  shifts: () => Promise.resolve({ members: [] }),
  commissions: () => Promise.resolve(null),
  deliveries: () => Promise.resolve([]),
  toFill: () => Promise.reject(new Error('down')),
  stock: () => Promise.resolve([category('ok'), category('low')]),
  scriptsExhausted: () => Promise.resolve({ creators: [] }),
  ...over,
});

describe('computeReview (ADR 0194 § 2)', () => {
  it('leaves a part that fails or gives nothing « pas encore mesurée », never the whole review', async () => {
    const failed: string[] = [];
    const review = await computeReview(
      sources(),
      {
        userId: OWNER,
        monday: '2026-11-09',
        timeZone: 'Europe/Paris',
        bounds: null,
        now: new Date('2026-11-16T07:00:00Z'),
      },
      (part) => failed.push(part),
    );
    expect(failed).toEqual(['to_fill']);
    expect(review.lyah).toEqual({ state: 'not_read' });
    expect(review.week).toBe('2026-11-09');
    expect(review.sales).toEqual({ state: 'not_read' });
    // No bounds set: the buyers are not read at all.
    expect(review.buyers).toEqual({ state: 'not_read' });
    expect(review.margin).toEqual({ state: 'not_read' });
    expect(review.ahead.toFill).toEqual({ state: 'not_read' });
    expect(review.ahead.stock).toEqual({
      state: 'read',
      data: [{ creatorId: NORA, categories: [category('low')] }],
    });
    expect(review.objective).toEqual({ state: 'read', data: { objectiveMinor: null } });
    expect(review.unmeasured).toContain('red_lines');
  });
});
