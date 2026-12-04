import { CreatorRhythmSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  defOf,
  linesOf,
  loadOf,
  minutesToFit,
  minutesWords,
  outputsOf,
  publicationsOf,
  recessionOf,
  MINUTES_FIELDS,
  RESERVE_FIELDS,
  rhythmWith,
  settingsComplete,
  settingValuesOf,
  TIME_FIELDS,
  TODO_FIELDS,
  toggledOutputs,
  weekValueAsTemplate,
  weekWords,
  withTemplateValue,
  withWeekValue,
} from './model';

/* A demo creator's rhythm: invented values, never the agency's (CLAUDE.md rule 8 bis). */
const RHYTHM = CreatorRhythmSchema.parse({
  sessionsPerWeek: 2,
  feedVideosPerDay: 1,
  massDmPerWeek: 2,
  scriptEveryDays: 10,
  scriptsInStock: 1,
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
const TEMPLATE = { kind: 'template' } as const;
const WEEK = { kind: 'week', week: '2026-12-14' } as const;

describe('her to-do as the owner reads it (onglet « Tournage »)', () => {
  it('reads each line of her rhythm as a counter, a weekly count and a time', () => {
    const lines = linesOf(RHYTHM, TEMPLATE, null, 9);
    const reels = lines.find((line) => line.def.source === 'reel');
    expect(reels).toMatchObject({ value: 2, unit: '2 par jour', perWeek: 14, minutes: 168, locked: false });
    // Her scripts' cadence is Agenda › Demandes' (9 days), never her rhythm's inherited one (recette L08-B03).
    expect(lines.find((line) => line.def.source === 'script')).toMatchObject({
      value: 9,
      unit: 'tous les 9 jours',
      locked: true,
      setInRequests: true,
      minutes: 50,
    });
    expect(lines.find((line) => line.def.source === 'gift')).toMatchObject({
      value: 1,
      unit: 'en réserve',
      perWeek: 0,
      minutes: 0,
    });
  });

  it('reads a week as weekly totals, what it changes marked with her rhythm’s value', () => {
    const lines = linesOf(RHYTHM, WEEK, { feedVideosPerWeek: 5 }, 9);
    expect(lines.find((line) => line.def.source === 'feed_video')).toMatchObject({
      value: 5,
      was: 7,
      minutes: 20,
    });
    expect(lines.find((line) => line.def.source === 'script')).toMatchObject({ locked: true });
  });

  it('drops a week’s change once it is her rhythm again, and the adjustment once empty', () => {
    const video = defOf('feed_video');
    expect(withWeekValue(RHYTHM, null, video, 5)).toEqual({ feedVideosPerWeek: 5 });
    expect(withWeekValue(RHYTHM, { feedVideosPerWeek: 5 }, video, 7)).toBeNull();
    expect(withWeekValue(RHYTHM, { feedVideosPerWeek: 5, sessionsPerWeek: 3 }, video, 7)).toEqual({
      sessionsPerWeek: 3,
    });
  });

  it('says a week’s total for every week only when it divides by day', () => {
    expect(weekValueAsTemplate(defOf('reel'), 14)).toBe(2);
    expect(weekValueAsTemplate(defOf('reel'), 8)).toBeNull();
    expect(weekValueAsTemplate(defOf('boudoir_session'), 3)).toBe(3);
  });

  it('never keeps more Reels a day than asked', () => {
    expect(withTemplateValue(RHYTHM, defOf('reel'), 0)).toMatchObject({
      instagramReelsPerDay: 0,
      instagramReelsKeptPerDay: 0,
    });
  });

  it('defers her posed photos first, then her Reels beyond those kept, as the planner does', () => {
    const lines = linesOf(RHYTHM, TEMPLATE, null, 9);
    const load = loadOf(RHYTHM, lines, null);
    expect(load).toMatchObject({ capacity: 400, asked: 389 });
    // 30 minutes over: 5 posts of 6 minutes.
    expect(recessionOf(RHYTHM, lines, 30)).toEqual({ posts: 5, reels: 0, stillOver: 0 });
    // 100 over: the 7 posts (42), then 5 Reels (60) of the 7 not kept.
    expect(recessionOf(RHYTHM, lines, 100)).toEqual({ posts: 7, reels: 5, stillOver: 0 });
    // More than both: what never recedes stays, said to the owner.
    expect(recessionOf(RHYTHM, lines, 200)).toEqual({ posts: 7, reels: 7, stillOver: 74 });
    expect(minutesToFit({ ...load, over: 40 })).toBe(30);
  });

  it('counts her publications by network, never a script nor a gift, the Mass DM by its own rhythm', () => {
    const lines = linesOf(RHYTHM, TEMPLATE, null, 9);
    const counts = publicationsOf(RHYTHM, lines);
    expect(counts.get('reveal')?.get('reveal.mass_dm')).toBe(2);
    expect(counts.get('reveal')?.has('reveal.script')).toBe(false);
    expect(counts.get('instagram')?.get('instagram.reel')).toBe(14);
  });

  it('adds and takes off an output, the others as they are', () => {
    const extract = { format: 'x.photo', extract: true } as const;
    const next = toggledOutputs(RHYTHM, 'boudoir_session', extract);
    expect(outputsOf(next, 'boudoir_session')).toContainEqual(extract);
    expect(outputsOf(toggledOutputs(next, 'boudoir_session', extract), 'boudoir_session')).not.toContainEqual(
      extract,
    );
  });

  it('says times and weeks in French', () => {
    expect(minutesWords(405)).toBe('6 h 45');
    expect(minutesWords(120)).toBe('2 h');
    expect(minutesWords(40)).toBe('40 min');
    expect(weekWords('2026-12-14')).toBe('Semaine du 14 déc.');
    expect(weekWords('2027-02-01')).toBe('Semaine du 1er févr.');
  });

  it('starts her gabarit empty and makes a rhythm of what the owner chose only (recette L08-B03)', () => {
    const fields = [...TIME_FIELDS, ...TODO_FIELDS, ...MINUTES_FIELDS, ...RESERVE_FIELDS];
    expect(settingValuesOf(null, fields)).toEqual({});
    expect(settingsComplete(fields, {})).toBe(false);
    expect(fields.map((field) => field.key)).not.toContain('scriptEveryDays');
    // Every field chosen (invented values): a whole rhythm, and nothing in it the dialog did not show.
    const chosen = Object.fromEntries(fields.map((field) => [field.key, field.min]));
    expect(settingsComplete(fields, chosen)).toBe(true);
    const made = rhythmWith(null, chosen);
    expect(made).not.toBeNull();
    expect(Object.keys(made ?? {}).sort()).toEqual(fields.map((field) => field.key).sort());
  });
});
