import { describe, expect, it } from 'vitest';

import {
  leverFor,
  openingDayOf,
  openingLightOf,
  openingReplyOf,
  openingTurnOf,
  warmAnswerOf,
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

describe('his warm answer', () => {
  it('needs him to play along, not a bare « ok »', () => {
    expect(warmAnswerOf(reading({ sentiment: 'neutral' }), undefined)).toBe(false);
    expect(warmAnswerOf(reading(), { suggestiveEmojis: 0 })).toBe(false);
    expect(warmAnswerOf(reading({ intent: 'flirt' }), undefined)).toBe(true);
    expect(warmAnswerOf(reading({ sentiment: 'aroused' }), undefined)).toBe(true);
    expect(warmAnswerOf(reading({ signals: ['states_desire'] }), undefined)).toBe(true);
    expect(warmAnswerOf(reading(), { suggestiveEmojis: 1 })).toBe(true);
    expect(warmAnswerOf(reading(), { suggestiveEmojis: 0, asksBack: true })).toBe(true);
  });
});

describe('his answer to her notch', () => {
  const reply = (
    previous: OpeningRecord | null,
    light: 'green' | 'orange' | 'red',
    more: { heSexualizes?: boolean; warm?: boolean } = {},
  ) =>
    openingReplyOf({
      previous,
      now: minutesLater(5),
      timeZone: ZONE,
      light,
      heSexualizes: more.heSexualizes ?? false,
      warm: more.warm ?? true,
    });

  it('goes on when he answers warmly, and waits on a lukewarm answer', () => {
    expect(reply(started(), 'green')).toEqual({
      kept: started(),
      triedToday: false,
      done: false,
      going: 'allusion',
      climbs: true,
    });
    expect(reply(started(), 'green', { warm: false })).toMatchObject({ going: 'allusion', climbs: false });
  });

  it('closes the day when he dodges or cools', () => {
    for (const light of ['orange', 'red'] as const) {
      const { kept, triedToday, done, going } = reply(started(), light);
      expect(kept?.dodgedAt, light).toEqual(minutesLater(5));
      expect({ triedToday, done, going }, light).toEqual({ triedToday: true, done: true, going: null });
    }
  });

  it('ends her switch when he follows her into it, holding nothing back afterwards', () => {
    const followed = reply(started(), 'green', { heSexualizes: true });
    expect(followed.kept?.followedAt).toEqual(minutesLater(5));
    expect(followed).toMatchObject({ triedToday: false, done: true });
    // A plain message of his later that day, mid-sexting: the cursor is not closed.
    expect(reply(started({ followedAt: NOW }), 'green', { warm: false })).toMatchObject({
      triedToday: false,
      done: true,
    });
  });

  it('never tries again the same day once dodged, and starts afresh another day', () => {
    expect(reply(started({ dodgedAt: NOW }), 'green').triedToday).toBe(true);
    const yesterday = started({ day: '2026-11-09', dodgedAt: NOW });
    const fresh = { triedToday: false, done: false, going: null, climbs: false };
    expect(reply(yesterday, 'green')).toEqual({ kept: yesterday, ...fresh });
    expect(reply(null, 'green')).toEqual({ kept: null, ...fresh });
  });
});

describe('her notch on this message', () => {
  const turn = (reply: OpeningReply, opens = true, complimented = false) =>
    openingTurnOf({ reply, opens, now: NOW, timeZone: ZONE, complimented });
  const fresh: OpeningReply = { kept: null, triedToday: false, done: false, going: null, climbs: false };
  const goes = (kept: OpeningRecord | null, going: OpeningReply['going']): OpeningReply => ({
    kept,
    triedToday: false,
    done: false,
    going,
    climbs: true,
  });

  it('starts with an allusion, then an avowal, then a scene, each on his answer', () => {
    const first = turn(fresh);
    expect(first).toMatchObject({ notch: 'allusion', lever: 'moment' });
    expect(first.written).toMatchObject({ day: '2026-11-10', notch: 'allusion', levers: ['moment'] });
    const second = turn(goes(first.written, 'allusion'));
    expect(second).toMatchObject({ notch: 'avowal', lever: 'troubled_avowal' });
    const third = turn(goes(second.written, 'avowal'));
    expect(third).toMatchObject({ notch: 'scene', lever: 'hypothesis' });
    expect(third.written?.levers).toEqual(['moment', 'troubled_avowal', 'hypothesis']);
    // The scene goes on with his words: no new lever.
    expect(turn(goes(third.written, 'scene'))).toMatchObject({
      notch: 'scene',
      lever: null,
    });
  });

  it('switches nothing when she may not open, once the day is over, or on a lukewarm answer', () => {
    expect(turn(fresh, false)).toEqual({ notch: null, lever: null, written: null });
    const dodged = started({ dodgedAt: NOW });
    expect(turn({ kept: dodged, triedToday: true, done: true, going: null, climbs: false })).toEqual({
      notch: null,
      lever: null,
      written: dodged,
    });
    const followed = started({ followedAt: NOW });
    expect(
      turn({ kept: followed, triedToday: false, done: true, going: null, climbs: false }).notch,
    ).toBeNull();
    expect(turn({ ...goes(started(), 'allusion'), climbs: false })).toEqual({
      notch: null,
      lever: null,
      written: started(),
    });
  });

  it('keeps the levers used with him across days', () => {
    const before = started({ day: '2026-11-09', dodgedAt: NOW, levers: ['moment', 'innuendo'] });
    const next = turn({ ...fresh, kept: before });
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

describe('her pause after his dodges in a row', () => {
  const PAUSE = { afterDodges: 2, days: 3 };
  const dayAt = (day: string) => new Date(`${day}T18:00:00Z`);
  const reply = (
    previous: OpeningRecord | null,
    day: string,
    more: { light?: 'green' | 'orange'; heSexualizes?: boolean } = {},
  ) =>
    openingReplyOf({
      previous,
      now: dayAt(day),
      timeZone: ZONE,
      light: more.light ?? 'green',
      heSexualizes: more.heSexualizes ?? false,
      warm: true,
      pause: PAUSE,
    });

  it('counts his dodges in a row, and forgets them once he follows', () => {
    expect(reply(started({ dodges: 1 }), '2026-11-10', { light: 'orange' }).kept?.dodges).toBe(2);
    expect(reply(started(), '2026-11-10', { light: 'orange' }).kept?.dodges).toBe(1);
    expect(reply(started({ dodges: 1000 }), '2026-11-10', { light: 'orange' }).kept?.dodges).toBe(1000);
    expect(reply(started({ dodges: 3 }), '2026-11-10', { heSexualizes: true }).kept?.dodges).toBe(0);
  });

  it('rests so many days once his dodges reach her count, then tries again', () => {
    const twice = started({ dodgedAt: NOW, dodges: 2 });
    expect(reply(twice, '2026-11-11')).toMatchObject({ triedToday: true, done: true });
    expect(reply(twice, '2026-11-13')).toMatchObject({ triedToday: true, done: true });
    expect(reply(twice, '2026-11-14')).toMatchObject({ triedToday: false, done: false });
    // Below her count, the next day as before.
    expect(reply(started({ dodgedAt: NOW, dodges: 1 }), '2026-11-11')).toMatchObject({ triedToday: false });
  });

  it('ends the pause when he goes there himself, and tries every day without her settings', () => {
    const twice = started({ dodgedAt: NOW, dodges: 2 });
    expect(reply(twice, '2026-11-11', { heSexualizes: true })).toMatchObject({
      triedToday: false,
      kept: { dodges: 0 },
    });
    const everyDay = openingReplyOf({
      previous: twice,
      now: dayAt('2026-11-11'),
      timeZone: ZONE,
      light: 'green',
      heSexualizes: false,
      warm: true,
    });
    expect(everyDay.triedToday).toBe(false);
  });

  it('carries his count onto her next try', () => {
    const next = openingTurnOf({
      reply: {
        kept: started({ day: '2026-11-09', dodgedAt: NOW, dodges: 1 }),
        triedToday: false,
        done: false,
        going: null,
        climbs: false,
      },
      opens: true,
      now: NOW,
      timeZone: ZONE,
      complimented: false,
    });
    expect(next.written?.dodges).toBe(1);
  });
});
