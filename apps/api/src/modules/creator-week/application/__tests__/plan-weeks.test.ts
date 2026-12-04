import type { WeekPlan } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { DEMO_RHYTHM, DEMO_SCRIPT_CADENCE_DAYS } from '../../../../__tests__/support/rhythm';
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
              gifts: 0,
              rhythm: unset.has(creatorId) ? null : DEMO_RHYTHM,
              adjustment: null,
              scriptCadenceDays: DEMO_SCRIPT_CADENCE_DAYS,
            }),
      shootDaysOf: () => Promise.resolve([]),
      dispoMinutes: () => Promise.resolve(new Map<number, number>()),
    },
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

  it('asks her next script by the cadence of Agenda › Demandes, the one that asks them (recette L08-B03)', async () => {
    // Her last script five days before the week; an inherited `scriptEveryDays` of one day (invented values).
    const plannedWith = async (scriptCadenceDays: number): Promise<string[]> => {
      const plans: WeekPlan[] = [];
      await planWeeks(
        {
          drafts: {
            creators: () => Promise.resolve(creators.slice(0, 1)),
            saveDraft: (_creatorId, _week, plan) => {
              plans.push(plan);
              return Promise.resolve('written');
            },
          },
          facts: {
            facts: () =>
              Promise.resolve({
                stock: { sessions: 0, videos: 0, stories: 0 },
                scripts: [],
                lastScriptAt: new Date('2026-11-18T12:00:00.000Z'),
                instagram: { posts: 0, reels: 0, stories: 0 },
                gifts: 0,
                rhythm: { ...DEMO_RHYTHM, scriptEveryDays: 1 },
                adjustment: null,
                scriptCadenceDays,
              }),
            shootDaysOf: () => Promise.resolve([]),
            dispoMinutes: () => Promise.resolve(new Map<number, number>()),
          },
        },
        SUNDAY_EVENING,
      );
      return plans.flatMap((plan) =>
        [...plan.shootDays.flatMap((day) => day.items), ...plan.deferred]
          .filter((item) => item.need === 'script')
          .map((item) => item.label),
      );
    };
    expect(await plannedWith(14)).toEqual([]);
    expect(await plannedWith(3)).toEqual(['Ton prochain script']);
  });
});
