import { CreatorRhythmSchema, type CreatorRhythm } from '@impera/contracts';

/**
 * A demo creator's rhythm for the tests (audit du 03/12): the paces ADR 0140 and ADR 0163 describe, never a real
 * creator's setting, which the owner enters in the CRM (CLAUDE.md, rule 8 bis).
 */
export const DEMO_RHYTHM: CreatorRhythm = CreatorRhythmSchema.parse({
  sessionsPerWeek: 3,
  feedVideosPerDay: 1,
  massDmPerWeek: 3,
  scriptsInStock: 3,
  giftsInStock: 3,
  voiceBeepsInStock: 1,
  voiceRealsInStock: 2,
  revealDaysAhead: 7,
  instagramPostsPerDay: 2,
  instagramReelsPerDay: 1,
  instagramStoriesPerDay: 4,
  instagramDaysAhead: 3,
  telegramWrittenPerDay: 2,
  telegramVideosPerDay: 1,
  shootDays: 2,
  shootDayMinutes: 240,
  minutesPerScript: 90,
  minutesPerSession: 60,
  minutesPerVideo: 5,
  minutesPerIdea: 45,
  minutesPerInstagramPost: 10,
  minutesPerInstagramReel: 15,
  minutesPerInstagramStory: 2,
});

/**
 * A demo cadence of her scripts in days (recette L08-B03): what Agenda › Demandes sets and her week reads, invented
 * like the rhythm above.
 */
export const DEMO_SCRIPT_CADENCE_DAYS = 14;
