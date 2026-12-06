import { describe, expect, it } from 'vitest';

import { addDays, wallClockToInstant } from '../../../scheduling/pure';
import {
  isRevealPublicCategory,
  planRevealWeek,
  publicOutputRefusal,
  spreadDays,
  type MediaIntensity,
  type PlannableMedia,
  type RevealPlanSettings,
} from '../reveal-plan';

const PARIS = 'Europe/Paris';
const WEEK = '2026-12-07';
const WEEK_DAYS = {
  days: Array.from({ length: 7 }, (_, i) => addDays(WEEK, i)),
  instantOf: (day: string, minute: number) => wallClockToInstant(day, minute, PARIS),
};

// Invented values (CLAUDE.md, rule 8 bis): the real rhythm is a setting of the CRM.
const SETTINGS: RevealPlanSettings = {
  shootsPerWeek: 3,
  videosPerWeek: 7,
  shootMinute: 19 * 60,
  videoMinute: 11 * 60,
};

const media = (
  id: string,
  day: number,
  described = true,
  fileId: string | null = null,
  intensity: MediaIntensity = 'soft',
): PlannableMedia => ({
  dropId: id,
  fileId,
  droppedAt: new Date(Date.UTC(2026, 10, day)),
  described,
  intensity: described ? intensity : null,
});

describe('her Reveal week (ADR 0136, CR-08 lot b)', () => {
  it('spreads the sessions over the week, never two the same day', () => {
    expect(spreadDays(3)).toEqual([0, 2, 4]);
    expect(spreadDays(7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(new Set(spreadDays(5)).size).toBe(5);
  });

  it('puts a session at its hour for her subscribers, the oldest first', () => {
    const plan = planRevealWeek({
      ...WEEK_DAYS,
      settings: SETTINGS,
      sessions: [media('s-new', 20), media('s-old', 10), media('s-mid', 15)],
      videos: [],
    });
    const shoots = plan.outputs.filter((output) => output.output === 'feed_shoot');
    expect(shoots.map((output) => [output.day, output.dropId])).toEqual([
      ['2026-12-07', 's-old'],
      ['2026-12-09', 's-mid'],
      ['2026-12-11', 's-new'],
    ]);
    expect(shoots.every((output) => output.audience === 'subscribers')).toBe(true);
    // 19 h in Paris in December is 18 h UTC.
    expect(shoots[0]?.at.toISOString()).toBe('2026-12-07T18:00:00.000Z');
  });

  it('sends the same video to the public video feed and to the story, at the same moment (§ 11)', () => {
    const plan = planRevealWeek({
      ...WEEK_DAYS,
      settings: SETTINGS,
      sessions: [],
      videos: [media('v1', 1, true, 'f1')],
    });
    const monday = plan.outputs.filter((output) => output.day === WEEK);
    expect(monday.map((output) => [output.output, output.fileId, output.audience])).toEqual([
      ['story', 'f1', 'public'],
      ['video_feed', 'f1', 'public'],
    ]);
    expect(monday[0]?.at.toISOString()).toBe('2026-12-07T10:00:00.000Z');
  });

  it('lets no story go out on a day without a video, and names the empty days', () => {
    const plan = planRevealWeek({
      ...WEEK_DAYS,
      settings: SETTINGS,
      sessions: [],
      videos: [media('v1', 1, true, 'f1')],
    });
    expect(plan.outputs.filter((output) => output.output === 'story')).toHaveLength(1);
    expect(plan.empty.filter((day) => day.output === 'video_feed')).toHaveLength(6);
    expect(plan.empty.filter((day) => day.output === 'feed_shoot').map((day) => day.day)).toEqual([
      '2026-12-07',
      '2026-12-09',
      '2026-12-11',
    ]);
  });

  it('holds a session without validated descriptions behind the ready ones (§ 4)', () => {
    const plan = planRevealWeek({
      ...WEEK_DAYS,
      settings: SETTINGS,
      sessions: [media('waits', 1, false), media('ready', 5)],
      videos: [],
    });
    const shoots = plan.outputs.filter((output) => output.output === 'feed_shoot');
    expect(shoots.map((output) => [output.dropId, output.state])).toEqual([
      ['ready', 'planned'],
      ['waits', 'waiting_description'],
    ]);
  });

  it('moves an output that falls in a live to the end of the live', () => {
    const plan = planRevealWeek({
      ...WEEK_DAYS,
      settings: SETTINGS,
      sessions: [media('s1', 1)],
      videos: [],
      lives: [{ start: new Date('2026-12-07T17:30:00Z'), end: new Date('2026-12-07T18:45:20Z') }],
    });
    const first = plan.outputs[0];
    expect(first?.at.toISOString()).toBe('2026-12-07T18:46:00.000Z');
    expect(first?.movedForLive).toBe(true);
  });

  it('never sends out in public a video more than suggestive, nor one not yet described (Charles, 03/12)', () => {
    const plan = planRevealWeek({
      ...WEEK_DAYS,
      settings: SETTINGS,
      sessions: [],
      videos: [media('hot', 1, true, 'f1', 'explicit'), media('fine', 2, true, 'f2', 'suggestive')],
    });
    const states = plan.outputs.filter((output) => output.output === 'story').map((o) => [o.fileId, o.state]);
    // The video that may go out takes the first day; the explicit one only shows when nothing else is left.
    expect(states).toEqual([
      ['f2', 'planned'],
      ['f1', 'too_explicit_for_public'],
    ]);
  });

  it('never lets an old explicit video hold a slot ahead of one that may go out', () => {
    const plan = planRevealWeek({
      ...WEEK_DAYS,
      settings: { ...SETTINGS, videosPerWeek: 1 },
      sessions: [],
      videos: [
        media('old-hot', 1, true, 'f1', 'hardcore'),
        media('waits', 2, false, 'f3'),
        media('fine', 3, true, 'f2'),
      ],
    });
    expect(
      plan.outputs.filter((output) => output.output === 'story').map((o) => [o.fileId, o.state]),
    ).toEqual([['f2', 'planned']]);
  });

  it('takes each media once', () => {
    const plan = planRevealWeek({
      ...WEEK_DAYS,
      settings: SETTINGS,
      sessions: [media('s1', 1), media('s2', 2), media('s3', 3), media('s4', 4)],
      videos: [media('v1', 1, true, 'f1'), media('v2', 2, true, 'f2')],
    });
    const sessions = plan.outputs
      .filter((output) => output.output === 'feed_shoot')
      .map((output) => output.dropId);
    expect(new Set(sessions).size).toBe(sessions.length);
    const feeds = plan.outputs
      .filter((output) => output.output === 'video_feed')
      .map((output) => output.fileId);
    expect(feeds).toEqual(['f1', 'f2']);
  });
});

describe('publicOutputRefusal (recette L08-B01)', () => {
  it('goes out in public only described, validated, and soft or suggestive', () => {
    expect(publicOutputRefusal([])).toBe('not_described_for_public');
    expect(publicOutputRefusal([{ validated: false, intensity: null }])).toBe('not_described_for_public');
    expect(
      publicOutputRefusal([
        { validated: true, intensity: 'soft' },
        { validated: false, intensity: null },
      ]),
    ).toBe('not_described_for_public');
    for (const intensity of ['explicit', 'hardcore', 'not_visible', 'unknown'])
      expect(publicOutputRefusal([{ validated: true, intensity }]), intensity).toBe(
        'too_explicit_for_public',
      );
    expect(
      publicOutputRefusal([
        { validated: true, intensity: 'soft' },
        { validated: true, intensity: 'suggestive' },
      ]),
    ).toBeNull();
  });

  it('guards the video of the public feed and the story, never a session for her subscribers', () => {
    expect(isRevealPublicCategory('feed_video')).toBe(true);
    expect(isRevealPublicCategory('reveal_story')).toBe(true);
    expect(isRevealPublicCategory('feed_shoot')).toBe(false);
    expect(isRevealPublicCategory('whale_gift')).toBe(false);
  });
});
