import { describe, expect, it } from 'vitest';

import {
  leverFor,
  openingDayOf,
  openingLightOf,
  openingReplyOf,
  openingTurnOf,
  type OpeningRecord,
  type OpeningReply,
} from '../opening';

const ZONE = 'Europe/Paris';
const NOW = new Date('2026-11-10T20:00:00Z');
const minutesLater = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

const reading = (
  more: { intent?: string; sentiment?: string; risks?: string[]; signals?: string[] } = {},
) => ({
  intent: more.intent ?? 'small_talk',
  sentiment: more.sentiment ?? 'positive',
  risks: more.risks ?? [],
  desireSignals: more.signals ?? [],
});

const started = (more: Partial<OpeningRecord> = {}): OpeningRecord => ({
  day: '2026-11-10',
  notch: 'allusion',
  at: NOW,
  dodgedAt: null,
  followedAt: null,
  levers: ['moment'],
  ...more,
});

describe('his lights before and during her switch', () => {
  it('reads red, orange and green from the brain only', () => {
    expect(openingLightOf(reading())).toBe('green');
    expect(openingLightOf(reading({ signals: ['busy_now'] }))).toBe('red');
    expect(openingLightOf(reading({ signals: ['someone_nearby'] }))).toBe('red');
    expect(openingLightOf(reading({ sentiment: 'negative' }))).toBe('red');
    expect(openingLightOf(reading({ intent: 'distress' }))).toBe('red');
    expect(openingLightOf(reading({ risks: ['money_trouble'] }))).toBe('red');
    expect(openingLightOf(reading({ signals: ['cold_reply'] }))).toBe('orange');
    expect(openingLightOf(reading({ signals: ['changes_subject'] }))).toBe('orange');
    expect(openingLightOf(reading({ signals: ['tired'] }))).toBe('orange');
    // Red wins over orange.
    expect(openingLightOf(reading({ signals: ['tired', 'busy_now'] }))).toBe('red');
  });
});

describe('her day', () => {
  it('is counted on her clock', () => {
    expect(openingDayOf(new Date('2026-11-10T22:30:00Z'), ZONE)).toBe('2026-11-10');
    expect(openingDayOf(new Date('2026-11-10T23:30:00Z'), ZONE)).toBe('2026-11-11');
  });
});

describe('his answer to her notch', () => {
  const reply = (previous: OpeningRecord | null, light: 'green' | 'orange' | 'red', heSexualizes = false) =>
    openingReplyOf({ previous, now: minutesLater(5), timeZone: ZONE, light, heSexualizes });

  it('goes on when he answers well', () => {
    expect(reply(started(), 'green')).toEqual({ kept: started(), triedToday: false, going: 'allusion' });
  });

  it('closes the day when he dodges or cools, and when he follows her into it himself', () => {
    for (const light of ['orange', 'red'] as const) {
      const { kept, triedToday, going } = reply(started(), light);
      expect(kept?.dodgedAt, light).toEqual(minutesLater(5));
      expect({ triedToday, going }, light).toEqual({ triedToday: true, going: null });
    }
    const followed = reply(started(), 'green', true);
    expect(followed.kept?.followedAt).toEqual(minutesLater(5));
    expect(followed.triedToday).toBe(true);
  });

  it('never tries again the same day once dodged, and starts afresh another day', () => {
    expect(reply(started({ dodgedAt: NOW }), 'green').triedToday).toBe(true);
    const yesterday = started({ day: '2026-11-09', dodgedAt: NOW });
    expect(reply(yesterday, 'green')).toEqual({ kept: yesterday, triedToday: false, going: null });
    expect(reply(null, 'green')).toEqual({ kept: null, triedToday: false, going: null });
  });
});

describe('her notch on this message', () => {
  const turn = (reply: OpeningReply, opens = true, complimented = false) =>
    openingTurnOf({ reply, opens, now: NOW, timeZone: ZONE, complimented });
  const fresh: OpeningReply = { kept: null, triedToday: false, going: null };

  it('starts with an allusion, then an avowal, then a scene, each on his answer', () => {
    const first = turn(fresh);
    expect(first).toMatchObject({ notch: 'allusion', lever: 'moment' });
    expect(first.written).toMatchObject({ day: '2026-11-10', notch: 'allusion', levers: ['moment'] });
    const second = turn({ kept: first.written, triedToday: false, going: 'allusion' });
    expect(second).toMatchObject({ notch: 'avowal', lever: 'troubled_avowal' });
    const third = turn({ kept: second.written, triedToday: false, going: 'avowal' });
    expect(third).toMatchObject({ notch: 'scene', lever: 'hypothesis' });
    expect(third.written?.levers).toEqual(['moment', 'troubled_avowal', 'hypothesis']);
    // The scene goes on with his words: no new lever.
    expect(turn({ kept: third.written, triedToday: false, going: 'scene' })).toMatchObject({
      notch: 'scene',
      lever: null,
    });
  });

  it('switches nothing when she may not open, or tried today', () => {
    expect(turn(fresh, false)).toEqual({ notch: null, lever: null, written: null });
    const dodged = started({ dodgedAt: NOW });
    expect(turn({ kept: dodged, triedToday: true, going: null })).toEqual({
      notch: null,
      lever: null,
      written: dodged,
    });
  });

  it('keeps the levers used with him across days', () => {
    const before = started({ day: '2026-11-09', dodgedAt: NOW, levers: ['moment', 'innuendo'] });
    const next = turn({ kept: before, triedToday: false, going: null });
    expect(next).toMatchObject({ notch: 'allusion', lever: 'tease' });
    expect(next.written).toMatchObject({ dodgedAt: null, levers: ['moment', 'innuendo', 'tease'] });
  });
});

describe('the lever of a notch', () => {
  it('takes one never used with him first, then the one used longest ago', () => {
    expect(leverFor('avowal', [], false)).toBe('troubled_avowal');
    expect(leverFor('avowal', ['troubled_avowal'], false)).toBe('callback');
    expect(leverFor('avowal', ['reading', 'troubled_avowal', 'callback'], false)).toBe('reading');
  });

  it('turns his compliment back only when he paid her one', () => {
    const allButCompliment = [
      'moment',
      'innuendo',
      'tease',
      'guess',
      'callback',
      'reading',
      'challenge',
      'game',
      'seed',
    ] as const;
    expect(leverFor('allusion', allButCompliment, true)).toBe('compliment_back');
    expect(leverFor('allusion', allButCompliment, false)).toBe('moment');
  });
});
