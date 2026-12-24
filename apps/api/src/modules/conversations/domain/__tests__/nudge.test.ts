import type { NudgeSetting } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  alreadySaid,
  byTierThenDate,
  nudgeChance,
  nudgeRoom,
  repeatsHook,
  waitUntil,
  type NudgeMoment,
} from '../nudge';

/** Invented values, none of them the agency's. */
const setting: NudgeSetting = {
  enabled: true,
  quietHours: { whale: 10, very_good: 10, good: 20, payer: 30, new: null },
  maxPerDay: 1,
  secondAfterHours: null,
  unansweredWaitHours: 40,
  unansweredBeforeSpacing: 2,
  spacedDays: [5, 12],
  afterMassMessageHours: 4,
  maxPerDayAllFans: 6,
  maxAwaiting: 4,
  validHours: 5,
};
const now = new Date('2026-12-20T15:00:00Z');
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
const moment = (change: Partial<NudgeMoment> = {}): NudgeMoment => ({
  now,
  dayStart: ago(15),
  setting,
  tier: 'whale',
  spacedOnly: false,
  lastInboundAt: ago(12),
  lastOutboundAt: ago(11),
  lastMassAt: null,
  nudgedAt: [],
  judged: null,
  ...change,
});
const why = (change: Partial<NudgeMoment>) => {
  const chance = nudgeChance(moment(change));
  return chance.open ? 'open' : chance.why;
};

describe('when she may write first (ADR 0208 § 3)', () => {
  it('waits the hours of his tier since their last message, whoever wrote it', () => {
    expect(nudgeChance(moment())).toEqual({ open: true, dueAt: ago(1), unanswered: 0 });
    expect(why({ lastOutboundAt: ago(9) })).toBe('too_soon');
    expect(why({ tier: 'good' })).toBe('too_soon');
    expect(why({ tier: 'good', lastInboundAt: ago(22), lastOutboundAt: ago(21) })).toBe('open');
  });

  it('never writes to a tier the owner left out, to a fan who never wrote, nor switched off', () => {
    expect(why({ tier: 'new' })).toBe('tier_off');
    expect(why({ lastInboundAt: null })).toBe('never_wrote');
    expect(why({ setting: { ...setting, enabled: false } })).toBe('off');
  });

  it('writes once a day, and twice only when he answered the first', () => {
    expect(why({ nudgedAt: [ago(14)] })).toBe('day_cap');
    const two: NudgeSetting = { ...setting, maxPerDay: 2, secondAfterHours: 3 };
    expect(why({ setting: two, nudgedAt: [ago(14)] })).toBe('open');
    expect(why({ setting: two, nudgedAt: [ago(14)], lastOutboundAt: ago(2) })).toBe('too_soon');
    // The first left unanswered: no second.
    expect(why({ setting: two, nudgedAt: [ago(8)], lastOutboundAt: ago(8) })).toBe('day_cap');
    expect(why({ setting: two, nudgedAt: [ago(14), ago(13)] })).toBe('day_cap');
  });

  it('waits longer after one he left unanswered', () => {
    const left = (hours: number) => ({
      lastInboundAt: ago(100),
      lastOutboundAt: ago(hours),
      nudgedAt: [ago(hours)],
    });
    expect(why(left(39))).toBe('too_soon');
    expect(nudgeChance(moment(left(41)))).toMatchObject({ open: true, unanswered: 1 });
  });

  it('counts the spaced days once too many are unanswered, then lets him be', () => {
    const nudged = (...hours: number[]) => ({
      lastInboundAt: ago(24 * 30),
      lastOutboundAt: ago(hours.at(-1) ?? 0),
      nudgedAt: hours.map(ago),
    });
    // Two unanswered: the first spaced day is long past, but as far from the last nudge as it says.
    expect(why(nudged(300, 100))).toBe('too_soon');
    expect(why(nudged(300, 121))).toBe('open');
    // Then seven days later (12 − 5), then nothing.
    expect(why(nudged(400, 300, 160))).toBe('too_soon');
    expect(why(nudged(400, 300, 170))).toBe('open');
    expect(why(nudged(500, 400, 300, 200))).toBe('spaced_over');
  });

  it('gives a fan without a tier, or one who hesitates, the spaced days alone', () => {
    expect(why({ tier: null })).toBe('too_soon');
    expect(why({ tier: null, lastInboundAt: ago(121), lastOutboundAt: ago(120) })).toBe('open');
    expect(why({ spacedOnly: true })).toBe('too_soon');
    expect(why({ tier: null, lastInboundAt: ago(500), setting: { ...setting, spacedDays: [] } })).toBe(
      'spaced_over',
    );
  });

  it('keeps her decision until its day, unless he wrote since', () => {
    expect(why({ judged: { at: ago(3), until: ago(-20) } })).toBe('judged');
    expect(why({ judged: { at: ago(3), until: ago(1) } })).toBe('open');
    expect(why({ judged: { at: ago(13), until: ago(-20) } })).toBe('open');
  });

  it('stays away from a mass message', () => {
    expect(why({ lastMassAt: ago(3) })).toBe('mass_message');
    expect(why({ lastMassAt: ago(5) })).toBe('open');
  });
});

describe('the order, the room and the last checks', () => {
  it('puts payers first, then the longest due', () => {
    const fans = [
      { id: 'none', tier: null, at: ago(90) },
      { id: 'new', tier: 'new' as const, at: ago(50) },
      { id: 'whale late', tier: 'whale' as const, at: ago(1) },
      { id: 'whale', tier: 'whale' as const, at: ago(5) },
    ];
    expect(fans.toSorted(byTierThenDate((fan) => fan)).map((fan) => fan.id)).toEqual([
      'whale',
      'whale late',
      'new',
      'none',
    ]);
  });

  it('writes no more than the day and the team allow', () => {
    expect(nudgeRoom(setting, { today: 0, awaiting: 0 })).toBe(4);
    expect(nudgeRoom(setting, { today: 5, awaiting: 0 })).toBe(1);
    expect(nudgeRoom(setting, { today: 0, awaiting: 9 })).toBe(0);
  });

  it('keeps the day she said within bounds', () => {
    const day = (value: string | null) => waitUntil({ waitUntil: value }, now).toISOString();
    expect(day('2026-12-24')).toBe('2026-12-24T00:00:00.000Z');
    expect(day(null)).toBe('2026-12-21T15:00:00.000Z');
    expect(day('2026-12-01')).toBe('2026-12-21T15:00:00.000Z');
    expect(day('2027-06-01')).toBe('2027-01-19T15:00:00.000Z');
  });

  it('refuses the same hook twice, never something of his', () => {
    expect(repeatsHook('playful', 'playful')).toBe(true);
    expect(repeatsHook('playful', 'question')).toBe(false);
    expect(repeatsHook('his_life', 'his_life')).toBe(false);
    expect(repeatsHook(null, null)).toBe(false);
  });

  it('sees the same words behind another emoji', () => {
    expect(alreadySaid(['Alors, ce week-end ? 😏'], ['alors ce week end'])).toBe(true);
    expect(alreadySaid(['Alors, ce week-end ?'], ['alors, ce soir ?'])).toBe(false);
    expect(alreadySaid(['😏'], ['😘'])).toBe(false);
  });
});
