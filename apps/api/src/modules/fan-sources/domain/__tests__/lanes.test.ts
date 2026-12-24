import { describe, expect, it } from 'vitest';

import { spanOf } from '../read';
import type { RedirectDay, RedirectTrail } from '../sources';

import { link, linkDay, read, TODAY, trail } from './facts';

/** Every link and figure here is invented. */
const EARLY = '2030-06-01';
const counted = (one: RedirectTrail, day: string, visits: number, clicks: number): RedirectDay => ({
  id: one.id,
  day,
  visits,
  clicks,
});

describe('the way from a post to the money (ADR 0206 § 8)', () => {
  it('keeps apart the places that have a tracking link of their own', () => {
    const bio = trail('a', EARLY);
    const story = trail('b', EARLY, { placement: 'story_daily' });
    const { lanes } = read({
      links: [link('a', 'instagram'), link('b', 'instagram', { revenueNet: 30_000 })],
      trails: [bio, story],
      redirectDays: [counted(bio, '2030-06-28', 200, 90), counted(story, '2030-06-28', 60, 45)],
    });
    expect(lanes).toEqual([
      {
        end: 'platform',
        places: ['bio'],
        source: 'instagram',
        readFrom: '2030-06-24',
        visits: 200,
        clicks: 90,
        arrived: 80,
        arrivedSinceRead: 80,
        fans: 20,
        fansSinceRead: 20,
        netMinor: 7000,
        netPerFanMinor: 100,
      },
      expect.objectContaining({
        places: ['story_daily'],
        visits: 60,
        clicks: 45,
        fans: 10,
        netPerFanMinor: 300,
      }),
    ]);
  });

  it('is one lane where two places share a tracking link: nothing is split', () => {
    const { lanes } = read({
      links: [link('a', 'instagram')],
      trails: [trail('a', EARLY), trail('a', EARLY, { placement: 'story_daily' })],
    });
    expect(lanes.map((lane) => lane.places)).toEqual([['bio', 'story_daily']]);
  });

  it('counts once a visitor who goes through two links of hers', () => {
    const page = trail('a', EARLY, { relays: true });
    const next = trail('a', EARLY, { fed: true, placement: 'other_network' });
    const { lanes, days } = read({
      links: [link('a', 'instagram')],
      trails: [page, next],
      redirectDays: [counted(page, '2030-06-28', 200, 90), counted(next, '2030-06-28', 88, 70)],
    });
    expect(lanes[0]).toMatchObject({ places: ['bio'], visits: 200, clicks: 70 });
    expect(days.find(({ day }) => day === '2030-06-28')?.visits).toEqual([{ place: 'bio', visits: 200 }]);
  });

  it('sets both sides beside each other over the days both were read', () => {
    const bio = trail('a', '2030-06-27');
    const { lanes } = read({
      links: [link('a', 'instagram')],
      linkDays: [linkDay('a', '2030-06-25', 3, 100), linkDay('a', '2030-06-28', 20, 7000)],
      trails: [bio],
      redirectDays: [counted(bio, '2030-06-28', 200, 90)],
    });
    expect(lanes[0]).toMatchObject({
      readFrom: '2030-06-27',
      clicks: 90,
      arrived: 92,
      arrivedSinceRead: 80,
      fans: 23,
      fansSinceRead: 20,
    });
  });

  it('gives no visit where one link of the lane is not read, or has nothing before it', () => {
    const links = [link('a', 'instagram')];
    const visitsOf = (trails: RedirectTrail[]) => read({ links, trails }).lanes[0]?.visits;
    expect(visitsOf([])).toBeNull();
    expect(visitsOf([trail('a', null)])).toBeNull();
    expect(visitsOf([trail('a', EARLY)])).toBe(0);
  });

  it('stops at Telegram, and says where the trace is lost', () => {
    const x = trail(null, EARLY, { placement: 'x' });
    const lost = trail(null, EARLY, { placement: 'story_daily', leadsTo: { kind: 'unknown' } });
    const { lanes } = read({
      links: [link('t', 'telegram')],
      linkDays: [linkDay('t', '2030-06-28', 5, 900)],
      trails: [x, lost, trail(null, EARLY, { leadsTo: null })],
      redirectDays: [counted(x, '2030-06-28', 80, 9), counted(lost, '2030-06-28', 50, 30)],
    });
    expect(lanes.map(({ end, places, visits, clicks, fans }) => [end, places, visits, clicks, fans])).toEqual(
      [
        ['platform', [], null, null, 5],
        ['telegram', ['x'], 80, 9, null],
        ['unknown', ['story_daily'], 50, 30, null],
      ],
    );
  });

  it('places a tracking link by the way that leads to it, unless the owner did or the ways differ', () => {
    const sourcesOf = (trails: RedirectTrail[], placement: 'reddit' | null = null) =>
      read({ links: [link('a', placement)], trails }).sources.map((one) => one.source);
    expect(sourcesOf([trail('a', EARLY)])).toEqual(['instagram']);
    expect(sourcesOf([trail('a', EARLY)], 'reddit')).toEqual(['reddit']);
    expect(sourcesOf([trail('a', EARLY), trail('a', EARLY, { placement: 'x' })])).toEqual([]);
    expect(sourcesOf([])).toEqual([]);
  });

  it('gives the hours of the day they click, from the links that reach the platform', () => {
    const bio = trail('a', EARLY);
    const { sources } = read({
      trails: [bio, trail(null, EARLY)],
      redirectHours: [{ id: bio.id, hour: 21, clicks: 14 }],
    });
    expect(sources.map((one) => [one.source, one.clicksByHour?.[21], one.clicksByHour?.length])).toEqual([
      ['instagram', 14, 24],
      ['x', undefined, undefined],
    ]);
  });
});

describe('day by day, and against the days before', () => {
  it('has every day of the span, and says a day the platform did not give', () => {
    const { days } = read({});
    expect(days).toHaveLength(7);
    expect(days[3]).toEqual({ day: '2030-06-27', fans: null, sources: [], visits: [] });
    expect(days[4]).toEqual({
      day: '2030-06-28',
      fans: 45,
      sources: [
        { source: 'instagram', fans: 20, netMinor: 7000 },
        { source: 'x', fans: 10, netMinor: 6000 },
      ],
      visits: [],
    });
  });

  it('compares whole days with as many before, today left out', () => {
    const bio = trail('a', EARLY);
    const whole = Array.from({ length: 13 }, (_, i) => `2030-06-${String(18 + i)}`);
    const { changes, sources } = read({
      firstLinkDay: EARLY,
      trails: [bio],
      linkDays: [
        linkDay('a', '2030-06-20', 10, 4000),
        linkDay('a', '2030-06-28', 20, 6000),
        linkDay('a', TODAY, 50, 9000),
      ],
      subscribers: whole.map((day) => ({ day, newSubscribers: day < '2030-06-24' ? 10 : 9 })),
      redirectDays: [counted(bio, '2030-06-20', 100, 50), counted(bio, '2030-06-28', 130, 60)],
    });
    expect(changes).toEqual({ visits: 30, arrived: 100, fans: -10, net: 50 });
    // The span itself keeps today, and nothing of the days before.
    expect(sources[0]?.fans).toBe(70);
  });

  it('compares nothing with days that were not read', () => {
    const none = { visits: null, arrived: null, fans: null, net: null };
    expect(read({}).changes).toEqual(none);
    expect(read({ firstLinkDay: '2030-06-20', trails: [trail('a', '2030-06-20')] }).changes).toEqual(none);
    const cut = spanOf({ days: 7, today: TODAY }, '2030-06-26');
    expect(read({ span: cut, firstLinkDay: '2030-06-26' }).changes).toEqual(none);
  });
});
