import { CreatorIdSchema, newId, UserIdSchema, type OwnerWeeklyReview } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { WeeklyReviewArchive } from '../../infra/db/reviews';
import type { WeeklyReviewSources } from '../compute';
import { runWeeklyReview } from '../job';

// Invented owner and creator (ADR 0010).
const OWNER = newId(UserIdSchema);
const NORA = newId(CreatorIdSchema);
const nothing = () => Promise.resolve(null);
const sources: WeeklyReviewSources = {
  creatorIds: () => Promise.resolve([NORA]),
  sales: nothing,
  objective: nothing,
  buyers: nothing,
  lyah: nothing,
  shifts: nothing,
  commissions: nothing,
  deliveries: () => Promise.resolve([]),
  toFill: nothing,
  stock: nothing,
  scriptsExhausted: nothing,
};

function archive(): WeeklyReviewArchive & { readonly frozen: Map<string, OwnerWeeklyReview> } {
  const frozen = new Map<string, OwnerWeeklyReview>();
  return {
    frozen,
    weeks: () => Promise.resolve([...frozen.keys()]),
    week: (_userId, monday) => Promise.resolve(frozen.get(monday) ?? null),
    freeze: (_userId, review) => {
      if (!frozen.has(review.week)) frozen.set(review.week, review);
      return Promise.resolve();
    },
    firstOwner: () => Promise.resolve(OWNER),
  };
}

const settings = {
  basketBoundsMinor: [],
  basketTargetBand: null,
  prioritiesMax: null,
  actionLinesMax: null,
  reviewHour: 9,
};
// Monday 16 November 2026, 11:30 in Paris: the week of the 9th is over and his hour has come.
const MONDAY_LATE = new Date('2026-11-16T10:30:00Z');

describe('weekly_review.compute tells the owners once their week is frozen (ADR 0194 § 1)', () => {
  it('announces the week frozen, once, its title alone', async () => {
    const told: string[] = [];
    const store = archive();
    const deps = {
      archive: store,
      settingsOf: () => Promise.resolve(settings),
      sources,
      agencyTimeZone: () => Promise.resolve('Europe/Paris'),
      announce: (monday: string) => {
        told.push(monday);
        return Promise.resolve(1);
      },
    };
    expect(await runWeeklyReview(deps, MONDAY_LATE, () => undefined)).toEqual({
      kind: 'frozen',
      week: '2026-11-09',
      failed: [],
      announced: 1,
    });
    // An hour later the week is already frozen: nobody is told again.
    expect(await runWeeklyReview(deps, new Date('2026-11-16T11:30:00Z'), () => undefined)).toEqual({
      kind: 'already',
      week: '2026-11-09',
    });
    expect(told).toEqual(['2026-11-09']);
  });

  it('keeps the week frozen when the notice fails, and logs it', async () => {
    const logged: string[] = [];
    const store = archive();
    const run = await runWeeklyReview(
      {
        archive: store,
        settingsOf: () => Promise.resolve(settings),
        sources,
        agencyTimeZone: () => Promise.resolve('Europe/Paris'),
        announce: () => Promise.reject(new Error('push down')),
      },
      MONDAY_LATE,
      (part) => logged.push(part),
    );
    expect(run).toEqual({ kind: 'frozen', week: '2026-11-09', failed: [], announced: 0 });
    expect(logged).toEqual(['announce']);
    expect(store.frozen.has('2026-11-09')).toBe(true);
  });
});
