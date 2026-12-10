import { ContentRequestIdSchema, WeekPlanSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { DEMO_RHYTHM, DEMO_SCRIPT_CADENCE_DAYS } from '../../../../__tests__/support/rhythm';
import { addDays } from '../../../scheduling/pure';
import { frameId, lineId } from '../ids';
import {
  chooseShootDays,
  daysInWeek,
  deliveryAsks,
  deliveryDue,
  mondayOf,
  packWeek,
  weekNeeds,
  weekSettingsOf,
  weekTasksOf,
  weekToPlan,
} from '../plan';

/** Invented weeks only (ADR 0010): a Monday of November 2026 and made-up requests. */
const WEEK = '2026-11-23';
const PARIS = 'Europe/Paris';
const request = (n: number) =>
  ContentRequestIdSchema.parse(`00000000-0000-4000-8000-00000000000${String(n)}`);

/** The demo creator's rhythm (never a real one, CLAUDE.md rule 8 bis). */
const SETTINGS = weekSettingsOf(DEMO_RHYTHM, DEMO_SCRIPT_CADENCE_DAYS);

const RECENT = '2026-11-16';
const facts = (
  stock: { sessions: number; videos: number; stories: number },
  scripts: { requestId: ReturnType<typeof request>; name: string | null }[] = [],
  lastScriptOn: string | null = RECENT,
  // Her Instagram held by default, so that each test reads its own lines (the demo rhythm's week of it).
  instagram = { posts: 14, reels: 7, stories: 28 },
  // Her gifts held by default too (the demo rhythm's reserve).
  gifts = DEMO_RHYTHM.giftsInStock,
) => ({ stock, scripts, lastScriptOn, instagram, gifts });

describe('what there is to shoot (ADR 0140 § 4, Charles’s rhythm of 20/11)', () => {
  it('asks each script, the boudoir sessions the stock lacks, the daily videos as one line, never a story (Charles, 27/11)', () => {
    const needs = weekNeeds(
      facts({ sessions: 1, videos: 2, stories: 4 }, [{ requestId: request(1), name: 'La douche' }]),
      WEEK,
      SETTINGS,
    );
    expect(needs.map((item) => [item.need, item.label, item.count, item.minutes])).toEqual([
      ['script', 'Script « La douche »', 1, 90],
      ['feed_shoot', 'Une séance boudoir', 1, 60],
      ['feed_shoot', 'Une séance boudoir', 1, 60],
      ['feed_video', '5 vidéos du jour', 5, 25],
    ]);
    expect(needs[0]?.requestId).toBe(request(1));
  });

  it('says on a session’s sheet all it feeds: its post, its Mass DM, the gifts never nude', () => {
    const lacking = DEMO_RHYTHM.giftsInStock - 1;
    const [session] = weekNeeds(
      facts({ sessions: DEMO_RHYTHM.sessionsPerWeek - 1, videos: 7, stories: 7 }, [], RECENT, undefined, 1),
      WEEK,
      SETTINGS,
    );
    expect(session?.sheet).toContain('Mass DM');
    expect(session?.sheet).toContain(
      `${String(lacking)} jolies photos sexy rien que pour les cadeaux, jamais publiées, jamais nues.`,
    );
  });

  it('asks the gifts her coffre lacks, shared across her sessions, and none when it is full (audit du 03/12)', () => {
    const giftsOn = (gifts: number): number[] =>
      weekNeeds(facts({ sessions: 0, videos: 7, stories: 7 }, [], RECENT, undefined, gifts), WEEK, SETTINGS)
        .filter((need) => need.need === 'feed_shoot')
        .map((need) => Number(/(\d+) joli/.exec(need.sheet ?? '')?.[1] ?? 0));
    const sessions = DEMO_RHYTHM.sessionsPerWeek;
    const empty = giftsOn(0);
    expect(empty).toHaveLength(sessions);
    expect(empty.reduce((sum, n) => sum + n, 0)).toBe(DEMO_RHYTHM.giftsInStock);
    expect(Math.max(...empty) - Math.min(...empty)).toBeLessThanOrEqual(1);
    const full = weekNeeds(facts({ sessions: 0, videos: 7, stories: 7 }), WEEK, SETTINGS).filter(
      (need) => need.need === 'feed_shoot',
    );
    for (const session of full) {
      expect(session.sheet).not.toContain('cadeaux');
      expect(session.sheet).toContain('Mass DM');
    }
  });

  it('asks nothing a full stock covers, and never makes up an idea', () => {
    expect(weekNeeds(facts({ sessions: 3, videos: 9, stories: 9 }), WEEK, SETTINGS)).toEqual([]);
  });

  it('asks the next script when none arrived for two weeks and none is asked', () => {
    const due = (lastScriptOn: string | null) =>
      weekNeeds(facts({ sessions: 3, videos: 7, stories: 7 }, [], lastScriptOn), WEEK, SETTINGS);
    expect(due('2026-11-09').map((item) => [item.need, item.label, item.requestId])).toEqual([
      ['script', 'Ton prochain script', null],
    ]);
    expect(due(null)).toHaveLength(1);
    expect(due('2026-11-10')).toEqual([]);
    // A script already asked stands for it.
    expect(
      weekNeeds(
        facts({ sessions: 3, videos: 7, stories: 7 }, [{ requestId: request(2), name: null }], null),
        WEEK,
        SETTINGS,
      ).map((item) => item.label),
    ).toEqual(['Ton prochain script']);
  });

  it('asks her next script by the cadence of Agenda › Demandes, never by her rhythm’s inherited one (L08-B03)', () => {
    // An inherited `scriptEveryDays` of one day, a cadence of ten days in Demandes (invented values, rule 8 bis).
    const settings = weekSettingsOf({ ...DEMO_RHYTHM, scriptEveryDays: 1 }, 10);
    expect(settings.scriptCadenceDays).toBe(10);
    const due = (lastScriptOn: string) =>
      weekNeeds(facts({ sessions: 3, videos: 7, stories: 7 }, [], lastScriptOn), WEEK, settings).map(
        (item) => item.label,
      );
    expect(due(addDays(WEEK, -9))).toEqual([]);
    expect(due(addDays(WEEK, -10))).toEqual(['Ton prochain script']);
  });

  it('asks the Mass DM of each session in her delivery', () => {
    expect([
      ...deliveryAsks([
        { need: 'feed_shoot', count: 1 },
        { need: 'feed_shoot', count: 1 },
        { need: 'feed_video', count: 7 },
      ]).entries(),
    ]).toEqual([
      ['feed_shoot', 2],
      ['mass_dm', 2],
      ['feed_video', 7],
    ]);
  });
});

describe('her Instagram, asked by her week too (audit du 03/12)', () => {
  it('asks the posts, Reels and photos of her days her week lacks, each as one line, the posed photos last', () => {
    const needs = weekNeeds(
      facts({ sessions: 3, videos: 7, stories: 0 }, [], RECENT, { posts: 10, reels: 7, stories: 3 }),
      WEEK,
      SETTINGS,
    );
    expect(needs.map((item) => [item.need, item.label, item.count, item.minutes])).toEqual([
      ['instagram_story', '25 photos de ta journée', 25, 50],
      ['instagram_post', '4 posts Instagram', 4, 40],
    ]);
  });

  it('asks nothing of a network her rhythm leaves at zero', () => {
    const quiet = weekSettingsOf(
      { ...DEMO_RHYTHM, instagramPostsPerDay: 0, instagramReelsPerDay: 0, instagramStoriesPerDay: 0 },
      DEMO_SCRIPT_CADENCE_DAYS,
    );
    expect(
      weekNeeds(
        facts({ sessions: 3, videos: 7, stories: 0 }, [], RECENT, { posts: 0, reels: 0, stories: 0 }),
        WEEK,
        quiet,
      ),
    ).toEqual([]);
  });
});

describe('her lines laid on her days (ADR 0140 § 5)', () => {
  const needs = weekNeeds(
    facts({ sessions: 0, videos: 0, stories: 0 }, [
      { requestId: request(1), name: 'Un' },
      { requestId: request(2), name: 'Deux' },
    ]),
    WEEK,
    SETTINGS,
  );

  it('spreads the week over her days, the scripts first, and moves what does not fit to the week after', () => {
    const packed = packWeek(needs, ['2026-11-25', '2026-11-28'], 240);
    const minutes = packed.shootDays.map((day) => day.items.reduce((sum, item) => sum + item.minutes, 0));
    expect(minutes.every((total) => total <= 240)).toBe(true);
    expect(packed.shootDays[0]?.items[0]?.need).toBe('script');
    expect(packed.shootDays[1]?.items[0]?.need).toBe('script');
    // 2 × 90 + 3 × 60 + 35 = 395 minutes: all of it fits in 480.
    expect(packed.deferred).toEqual([]);
    const cut = packed.shootDays.flatMap((day) => day.items).filter((item) => item.need === 'feed_video');
    expect(cut.reduce((sum, item) => sum + item.count, 0)).toBe(7);
  });

  it('never lets a script, a session or a video of the day recede: laid even on a full day, for the owner to read', () => {
    const packed = packWeek(needs, ['2026-11-25'], 250);
    const kept = packed.shootDays[0]?.items ?? [];
    expect(kept.map((item) => [item.need, item.count])).toEqual([
      ['script', 1],
      ['script', 1],
      ['feed_shoot', 1],
      ['feed_shoot', 1],
      ['feed_shoot', 1],
      ['feed_video', 7],
    ]);
    expect(packed.deferred).toEqual([]);
  });

  it('defers everything when no day is left', () => {
    expect(packWeek(needs, [], 240).deferred).toHaveLength(needs.length);
  });
});

describe('her shooting days (ADR 0140 § 1)', () => {
  it('keeps the weekdays she shot on the week before, as she moved them', () => {
    expect(chooseShootDays(WEEK, ['2026-11-17', '2026-11-21'], new Map([[5, 600]]), 2)).toEqual([
      '2026-11-24',
      '2026-11-28',
    ]);
  });

  it('takes the weekdays of her dispos with the most time, else Wednesday and Saturday', () => {
    expect(
      chooseShootDays(
        WEEK,
        [],
        new Map([
          [1, 60],
          [4, 300],
          [5, 300],
        ]),
        2,
      ),
    ).toEqual(['2026-11-26', '2026-11-27']);
    expect(chooseShootDays(WEEK, [], new Map(), 2)).toEqual(['2026-11-25', '2026-11-28']);
  });

  it('completes a week where she kept fewer days, and never proposes more than asked', () => {
    expect(chooseShootDays(WEEK, ['2026-11-20'], new Map(), 2)).toEqual(['2026-11-25', '2026-11-27']);
    expect(chooseShootDays(WEEK, ['2026-11-17', '2026-11-18', '2026-11-19'], new Map(), 2)).toHaveLength(2);
  });
});

describe('the week’s dates (ADR 0140 § 2 and § 9)', () => {
  it('is due on her Sunday at 23 h, in her zone', () => {
    expect(deliveryDue(WEEK, PARIS).toISOString()).toBe('2026-11-29T22:00:00.000Z');
    expect(deliveryDue(WEEK, 'America/Montreal').toISOString()).toBe('2026-11-30T04:00:00.000Z');
  });

  it('is computed once her Sunday 18 h has passed, for the week after', () => {
    expect(weekToPlan(new Date('2026-11-22T16:59:00Z'), PARIS)).toBeNull();
    expect(weekToPlan(new Date('2026-11-22T17:00:00Z'), PARIS)).toBe(WEEK);
    expect(weekToPlan(new Date('2026-11-21T20:00:00Z'), PARIS)).toBeNull();
    expect(weekToPlan(new Date('2026-11-22T23:30:00Z'), PARIS)).toBeNull();
  });

  it('names a week by its Monday, and keeps her days in it', () => {
    expect(mondayOf('2026-11-27')).toBe(WEEK);
    expect(daysInWeek(WEEK, ['2026-11-23', '2026-11-29'])).toBe(true);
    expect(daysInWeek(WEEK, ['2026-11-30'])).toBe(false);
  });
});

describe('a week the contract takes, with ids a replay finds again (ADR 0140 § 19)', () => {
  it('parses the plan the code builds with the default settings', () => {
    const packed = packWeek(
      weekNeeds(facts({ sessions: 0, videos: 0, stories: 0 }), WEEK, SETTINGS),
      ['2026-11-25', '2026-11-28'],
      240,
    );
    expect(() =>
      WeekPlanSchema.parse({
        ...packed,
        dueAt: deliveryDue(WEEK, PARIS).toISOString(),
        stock: { sessions: 0, videos: 0, stories: 0 },
        capacityMinutes: SETTINGS.capacityMinutes,
      }),
    ).not.toThrow();
  });

  it('draws the same uuid from the same parts, another from others', () => {
    const one = frameId('c', WEEK, 'shoot_day', '2026-11-25');
    expect(one).toBe(frameId('c', WEEK, 'shoot_day', '2026-11-25'));
    expect(one).not.toBe(frameId('c', WEEK, 'shoot_day', '2026-11-28'));
    expect(one).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
    expect(lineId(one, 0)).not.toBe(lineId(one, 1));
  });
});

describe('what recedes when her week is too full (onglet « Tournage », 03/12)', () => {
  /* A demo week: no stock, her Instagram all to shoot, a Reel a day kept (invented values, rule 8 bis). */
  const settings = weekSettingsOf({ ...DEMO_RHYTHM, instagramReelsKeptPerDay: 1 }, DEMO_SCRIPT_CADENCE_DAYS);
  const needs = weekNeeds(
    facts({ sessions: 3, videos: 7, stories: 0 }, [], RECENT, { posts: 0, reels: 0, stories: 0 }),
    WEEK,
    { ...settings, instagramPerWeek: { posts: 14, reels: 10, stories: 0 } },
  );

  it('lays the Reels kept right after the videos of the day, the posed photos last', () => {
    expect(needs.map((item) => [item.need, item.count])).toEqual([
      ['instagram_reel', 7],
      ['instagram_reel', 3],
      ['instagram_post', 14],
    ]);
  });

  it('defers her posed photos first, then her Reels, never under the Reels kept', () => {
    // 7 × 15 = 105 minutes kept; 120 leaves one more Reel, then nothing for the posts.
    const packed = packWeek(needs, ['2026-11-25'], 120, settings.reelsKept);
    expect(packed.shootDays[0]?.items.map((item) => [item.need, item.count, item.label])).toEqual([
      ['instagram_reel', 8, '8 Reels Instagram'],
    ]);
    expect(packed.deferred.map((item) => [item.need, item.count])).toEqual([
      ['instagram_reel', 2],
      ['instagram_post', 14],
    ]);
  });

  it('keeps the Reels kept even when the day has no room left', () => {
    const packed = packWeek(needs, ['2026-11-25'], 30, settings.reelsKept);
    expect(packed.shootDays[0]?.items.map((item) => [item.need, item.count])).toEqual([
      ['instagram_reel', 7],
    ]);
    expect(packed.deferred.map((item) => [item.need, item.count])).toEqual([
      ['instagram_reel', 3],
      ['instagram_post', 14],
    ]);
  });

  it('reads one week changed for that week only, her rhythm for the rest', () => {
    const adjusted = weekSettingsOf(DEMO_RHYTHM, DEMO_SCRIPT_CADENCE_DAYS, {
      feedVideosPerWeek: 5,
      sessionsPerWeek: 4,
      shootDayMinutes: 300,
    });
    expect(adjusted).toMatchObject({
      videosPerWeek: 5,
      sessionsPerWeek: 4,
      capacityMinutes: 300,
      reelsKept: 0,
    });
    expect(adjusted.instagramPerWeek).toEqual(SETTINGS.instagramPerWeek);
  });
});

describe('her free tasks of a week (onglet « Tournage », lot 2)', () => {
  it('takes her rhythm’s, then this week’s, each once', () => {
    const rhythm = {
      ...DEMO_RHYTHM,
      tasks: [{ label: 'Poster ses commentaires', note: null, cadence: 'daily' as const }],
    };
    const adjustment = {
      tasks: [
        { label: 'poster ses commentaires', note: null, cadence: 'daily' as const },
        { label: 'Préparer ses tenues', note: null, cadence: 'shoot_eve' as const },
      ],
    };
    expect(weekTasksOf(rhythm, adjustment).map((task) => task.label)).toEqual([
      'Poster ses commentaires',
      'Préparer ses tenues',
    ]);
    expect(weekTasksOf(DEMO_RHYTHM, null)).toEqual([]);
  });
});
