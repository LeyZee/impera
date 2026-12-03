import { describe, expect, it } from 'vitest';

import { DEMO_RHYTHM } from '../../../../__tests__/support/rhythm';
import { planWeeks, type PlanWeeksDeps } from '../plan-weeks';

/* Two invented creators, Sunday 22 November at 19 h 30 in Paris: both weeks are due. */
const SUNDAY_EVENING = new Date('2026-11-22T18:30:00.000Z');
const creators = [
  { creatorId: '0192f3a0-0000-7000-8000-0000000000c1', timeZone: 'Europe/Paris' },
  { creatorId: '0192f3a0-0000-7000-8000-0000000000c2', timeZone: 'Europe/Paris' },
];

function deps(unreadable: ReadonlySet<string>, unset: ReadonlySet<string> = new Set()): PlanWeeksDeps {
  return {
    drafts: {
      creators: () => Promise.resolve(creators),
      saveDraft: () => Promise.resolve('written'),
    },
    facts: {
      facts: (creatorId) =>
        unreadable.has(creatorId)
          ? Promise.reject(new Error('stock unreadable'))
          : Promise.resolve({
              stock: { sessions: 0, videos: 0, stories: 0 },
              scripts: [],
              lastScriptAt: null,
              instagram: { posts: 0, reels: 0, stories: 0 },
              rhythm: unset.has(creatorId) ? null : DEMO_RHYTHM,
            }),
      shootDaysOf: () => Promise.resolve([]),
      dispoMinutes: () => Promise.resolve(new Map<number, number>()),
    },
    adjustments: { forWeek: () => Promise.resolve(null) },
  };
}

describe('the hourly job of her week', () => {
  it('goes on past one creator whose figures cannot be read', async () => {
    const run = await planWeeks(deps(new Set([creators[0]?.creatorId ?? ''])), SUNDAY_EVENING);
    expect(run).toEqual({ outcomes: { written: 1 }, failed: [creators[0]?.creatorId], withoutRhythm: [] });
  });

  it('proposes no week to a creator without a rhythm, and says so (audit du 03/12)', async () => {
    const run = await planWeeks(deps(new Set(), new Set([creators[1]?.creatorId ?? ''])), SUNDAY_EVENING);
    expect(run).toEqual({ outcomes: { written: 1 }, failed: [], withoutRhythm: [creators[1]?.creatorId] });
  });

  it('throws when every creator failed, so that the worker logs and retries it', async () => {
    await expect(
      planWeeks(deps(new Set(creators.map((creator) => creator.creatorId))), SUNDAY_EVENING),
    ).rejects.toThrow('stock unreadable');
  });
});
