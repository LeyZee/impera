import { describe, expect, it } from 'vitest';

import { spanOf, subscriberRange, type FanSourceFacts } from '../read';

import { boost, link, linkDay, read, TODAY } from './facts';

describe('the span (ADR 0206 § 2)', () => {
  it('counts today, and is cut to the first day her links were read', () => {
    expect(spanOf({ days: 7, today: TODAY }, '2030-01-01')).toEqual({
      days: 7,
      from: '2030-06-24',
      to: TODAY,
      covered: 7,
    });
    expect(spanOf({ days: 30, today: TODAY }, '2030-06-21')).toMatchObject({
      from: '2030-06-21',
      covered: 10,
    });
  });

  it('reads the subscribers back to the weeks before the oldest boost', () => {
    const span = spanOf({ days: 7, today: TODAY }, null);
    // Its six whole days are compared with the six before them.
    expect(subscriberRange(span, [])).toEqual({ from: '2030-06-18', to: TODAY });
    // Cut by the first day read, it is compared with nothing.
    expect(subscriberRange(spanOf({ days: 7, today: TODAY }, '2030-06-26'), []).from).toBe('2030-06-26');
    expect(subscriberRange(span, [boost('2030-06-29'), boost('2030-06-01')]).from).toBe('2030-05-04');
  });
});

describe('what an hour brings', () => {
  it('divides the net of the span by the hours noted over the days read', () => {
    const { sources, answer } = read({});
    // 7 h a week over seven days; 1 h a week.
    expect(sources.map((one) => [one.source, one.fans, one.netPerHourMinor])).toEqual([
      ['instagram', 20, 1000],
      ['x', 10, 6000],
    ]);
    expect(answer).toEqual({ state: 'ready', ranking: ['x', 'instagram'] });
    // Half the span read, half the hours.
    const half = read({ span: { days: 7, from: '2030-06-24', to: '2030-06-30', covered: 14 } });
    expect(half.sources[0]?.netPerHourMinor).toBe(500);
  });

  it('gives the net of a fan since the links were made, never over the span', () => {
    const { sources, netPerFanMinor } = read({});
    expect(sources[0]?.life).toEqual({ fans: 100, netMinor: 10_000, netPerFanMinor: 100 });
    expect(netPerFanMinor).toBe(100);
  });

  it('adds up the links of one place', () => {
    const { sources } = read({
      links: [link('a', 'instagram'), link('b', 'instagram', { revenueNet: 30_000 })],
    });
    expect(sources).toHaveLength(1);
    expect(sources[0]).toMatchObject({ fans: 30, netMinor: 13_000, life: { fans: 200, netMinor: 40_000 } });
  });

  it('never takes a net not given for zero, unless there was no amount', () => {
    const { sources, answer } = read({
      linkDays: [
        linkDay('a', '2030-06-28', 20, null),
        linkDay('b', '2030-06-28', 10, null, { revenueInclVat: 0 }),
      ],
    });
    expect(sources.map((one) => one.netMinor)).toEqual([null, 0]);
    expect(sources[0]?.netPerHourMinor).toBeNull();
    expect(answer).toEqual({ state: 'net_missing' });
  });
});

describe('when no source can be named', () => {
  const settings = { minimumFans: null, lastPublicPostOn: null, discover: null };
  it.each<[string, Partial<FanSourceFacts>, object]>([
    ['no link', { links: [], linkDays: [] }, { state: 'no_links' }],
    ['no place', { links: [link('a', null)] }, { state: 'unplaced' }],
    ['one source', { links: [link('a', 'x'), link('b', null)] }, { state: 'single' }],
    ['no minimum set', { settings }, { state: 'minimum_missing' }],
    ['too few fans', { settings: { ...settings, minimumFans: 11 } }, { state: 'too_early' }],
    [
      'hours not noted',
      { minutes: new Map([['x', 60]]) },
      { state: 'hours_missing', sources: ['instagram'] },
    ],
  ])('says it: %s', (_, facts, expected) => {
    expect(read(facts).answer).toEqual(expected);
  });
});

describe('the fans no link explains', () => {
  it('is the total less the placed links, a link without a place left in it', () => {
    expect(read({})).toMatchObject({ totalFans: 45, unlinkedFans: 15 });
    const { unlinkedFans, links } = read({ links: [link('a', 'instagram'), link('b', null)] });
    expect(unlinkedFans).toBe(25);
    expect(links.map((one) => [one.platformLinkId, one.fans])).toEqual([
      ['b', 10],
      ['a', 20],
    ]);
  });

  it('is never below zero, and unknown when no day was read', () => {
    // Her links alone brought 30: the total never says fewer.
    expect(read({ subscribers: [{ day: '2030-06-28', newSubscribers: 3 }] })).toMatchObject({
      totalFans: 30,
      unlinkedFans: 0,
    });
    expect(read({ subscribers: [] })).toMatchObject({ totalFans: null, unlinkedFans: null });
  });
});

describe('the visibility the fans of her links give', () => {
  it('counts its own days, every link in, whatever the span', () => {
    const seen: number[] = [];
    const visibility = {
      days: 10,
      bonus: (fans: number) => {
        seen.push(fans);
        return { percent: 1, maxPercent: 2, fansToNext: 1, nextPercent: 2, fansForMax: 9 };
      },
    };
    const linkDays = [
      linkDay('a', '2030-06-20', 100, 0),
      linkDay('a', '2030-06-21', 4, 0),
      linkDay('b', '2030-06-29', 3, 0),
    ];
    const { visibility: given } = read({ links: [link('a', 'x'), link('b', null)], linkDays, visibility });
    expect(seen).toEqual([7]);
    expect(given).toMatchObject({ fans: 7, percent: 1 });
    expect(read({ links: [], linkDays: [], visibility }).visibility).toBeNull();
  });
});

describe('what a boost brought', () => {
  const subscribers = [
    { day: '2030-05-29', newSubscribers: 10 },
    { day: '2030-06-05', newSubscribers: 20 },
    { day: '2030-06-12', newSubscribers: 30 },
    { day: '2030-06-19', newSubscribers: 40 },
    { day: '2030-06-26', newSubscribers: 85 },
  ];

  it('compares its day with the four same days before it', () => {
    expect(read({ subscribers, boosts: [boost('2030-06-26')] }).boosts[0]?.result).toEqual({
      fans: 85,
      usualFans: 25,
      weeks: 4,
      extraFans: 60,
      costPerFanMinor: 50,
    });
  });

  it('leaves out a day boosted too, and one not read', () => {
    const { boosts } = read({
      subscribers: subscribers.slice(1),
      boosts: [boost('2030-06-26'), boost('2030-06-19')],
    });
    expect(boosts[0]?.result).toMatchObject({ usualFans: 25, weeks: 2 });
  });

  it('gives no cost when it brought nobody more, and no result before its day is over', () => {
    const { boosts } = read({
      subscribers: [...subscribers.slice(0, 4), { day: '2030-06-26', newSubscribers: 25 }],
      boosts: [boost(TODAY), boost('2030-06-26'), boost('2030-01-15')],
    });
    expect(boosts.map((one) => one.result)).toEqual([
      null,
      { fans: 25, usualFans: 25, weeks: 4, extraFans: 0, costPerFanMinor: null },
      null,
    ]);
  });
});
