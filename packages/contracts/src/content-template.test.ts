import { describe, expect, it } from 'vitest';

import {
  CONTENT_FORMATS,
  ContentOutputsSchema,
  SHOOT_SOURCES,
  SHOOT_SOURCE_RULES,
  outputRefusal,
  platformOf,
} from './content-template';
import { CreatorRhythmSchema, WeekAdjustmentSchema, weekTotalsOf } from './creator-week';

describe('the formats each network really offers (onglet « Tournage », 03/12)', () => {
  it('reads each format as one of the four networks', () => {
    expect(new Set(CONTENT_FORMATS.map(platformOf))).toEqual(
      new Set(['reveal', 'instagram', 'x', 'telegram']),
    );
  });

  it('never lets a paid medium leave Reveal, except as a tame extract', () => {
    for (const source of SHOOT_SOURCES) {
      const rule = SHOOT_SOURCE_RULES[source];
      if (!rule.paid) continue;
      expect(rule.direct.every((format) => platformOf(format) === 'reveal')).toBe(true);
      expect(rule.extract.every((format) => ['x', 'telegram'].includes(platformOf(format)))).toBe(true);
    }
  });

  it('keeps the Reels for Instagram alone, and the video of the day off Instagram', () => {
    expect(SHOOT_SOURCE_RULES.reel.direct.map(platformOf)).toEqual(['instagram']);
    expect(SHOOT_SOURCE_RULES.feed_video.direct.map(platformOf)).not.toContain('instagram');
  });

  it('says why a format is refused, in a line', () => {
    expect(outputRefusal('boudoir_session', { format: 'instagram.post', extract: false })).toBe(
      'Payant : ne sort jamais de Reveal.',
    );
    expect(outputRefusal('boudoir_session', { format: 'instagram.story', extract: true })).toBe(
      'Un extrait sage ne va que sur X ou Telegram.',
    );
    expect(outputRefusal('reel', { format: 'x.video', extract: false })).toBe(
      'Ce format ne va pas avec ce média.',
    );
    expect(outputRefusal('feed_video', { format: 'x.video', extract: true })).toBe(
      'Un média public sort tel quel, sans extrait.',
    );
    expect(outputRefusal('boudoir_session', { format: 'x.photo', extract: true })).toBeNull();
  });

  it('refuses an incoherent output and one listed twice', () => {
    expect(
      ContentOutputsSchema.safeParse({ script: [{ format: 'telegram.post', extract: false }] }).success,
    ).toBe(false);
    const twice = {
      reel: [
        { format: 'instagram.reel', extract: false },
        { format: 'instagram.reel', extract: false },
      ],
    };
    expect(ContentOutputsSchema.safeParse(twice).success).toBe(false);
    expect(
      ContentOutputsSchema.safeParse({
        boudoir_session: [{ format: 'reveal.subscriber_feed', extract: false }],
      }).success,
    ).toBe(true);
  });
});

describe('one week of her to-do changed for that week only', () => {
  /* Invented values (CLAUDE.md rule 8 bis). */
  const rhythm = CreatorRhythmSchema.parse({
    sessionsPerWeek: 2,
    feedVideosPerDay: 1,
    massDmPerWeek: 1,
    scriptEveryDays: 10,
    scriptsInStock: 1,
    giftsPerSession: 1,
    giftsInStock: 1,
    voiceBeepsInStock: 1,
    voiceRealsInStock: 1,
    revealDaysAhead: 3,
    instagramPostsPerDay: 1,
    instagramReelsPerDay: 2,
    instagramStoriesPerDay: 3,
    instagramDaysAhead: 2,
    telegramWrittenPerDay: 1,
    telegramVideosPerDay: 1,
    shootDays: 2,
    shootDayMinutes: 200,
    minutesPerScript: 50,
    minutesPerSession: 40,
    minutesPerVideo: 4,
    minutesPerIdea: 20,
    minutesPerInstagramPost: 6,
    minutesPerInstagramReel: 12,
    minutesPerInstagramStory: 1,
    instagramReelsKeptPerDay: 1,
  });

  it('reads her rhythm as weekly totals', () => {
    expect(weekTotalsOf(rhythm, null)).toEqual({
      sessions: 2,
      feedVideos: 7,
      instagramPosts: 7,
      instagramReels: 14,
      instagramStories: 21,
      instagramReelsKept: 7,
      shootDayMinutes: 200,
    });
  });

  it('replaces what the week names, never more Reels kept than asked', () => {
    const adjustment = WeekAdjustmentSchema.parse({ feedVideosPerWeek: 5, instagramReelsPerWeek: 3 });
    expect(weekTotalsOf(rhythm, adjustment)).toMatchObject({
      feedVideos: 5,
      instagramReels: 3,
      instagramReelsKept: 3,
    });
  });

  it('refuses a field it does not know', () => {
    expect(WeekAdjustmentSchema.safeParse({ price: 3 }).success).toBe(false);
  });
});
