import { describe, expect, it } from 'vitest';

import { lane, MONTH, NOW, TODAY } from './fixture';
import {
  agreementOf,
  boostsOf,
  clickPeak,
  doorsOf,
  feedersOf,
  findingsOf,
  freeLinks,
  headsOf,
  hubView,
  isLate,
  laneViews,
  shareBounds,
  verdictOf,
  weekdayPeak,
} from './model';

const lanes = laneViews(MONTH);
const named = (name: string) => {
  const found = lanes.find((one) => one.name === name);
  if (found === undefined) throw new Error(`no lane ${name}`);
  return found;
};

describe('laneViews', () => {
  it('orders the way: the pages, the channel, then those nobody can follow', () => {
    expect(lanes.map(({ name, kind }) => [name, kind])).toEqual([
      ['Instagram, bio', 'through'],
      ['Instagram, stories', 'through'],
      ['X', 'in'],
      ['Threads', 'in'],
      ['Canal Telegram', 'out'],
      ['Sans lien de suivi', 'rest'],
    ]);
  });

  it('never says what a network brought through the channel: the lane stops there', () => {
    const x = named('X');
    expect(x.to).toBeNull();
    expect(x.flowsInto).toBe(named('Canal Telegram').key);
    expect(x.figures.map(({ value }) => value)).toEqual(['780', null, null, null]);
  });

  it('writes a dash for what nobody counted, never a zero', () => {
    const [direct] = laneViews({
      ...MONTH,
      lanes: [
        lane({
          places: [],
          source: 'tiktok',
          readFrom: null,
          visits: null,
          clicks: null,
          arrivedSinceRead: null,
        }),
      ],
    });
    expect(direct?.from?.note).toBe('visites pas comptées');
    expect(direct?.figures[0].value).toBeNull();
    expect(direct?.name).toBe('TikTok');
  });

  it('says from when visits are read, where the span is longer', () => {
    const [late] = laneViews({ ...MONTH, lanes: [lane({ readFrom: '2026-11-12' })] });
    expect(late?.from?.note).toBe('3\u00a0000\u00a0visites depuis le 12\u00a0novembre');
  });

  it('counts the clicks into the channel, in the singular too', () => {
    expect(hubView(lanes)?.note).toBe('224\u00a0clics y mènent');
    expect(hubView(lanes.filter(({ kind }) => kind === 'through'))).toBeNull();
  });
});

describe('headsOf', () => {
  it('leaves the channel out of the visits, and refuses a sum that misses a part', () => {
    expect(headsOf(MONTH, lanes)).toEqual({
      visits: 3_000 + 540 + 780 + 360,
      arrived: 1_440 + 350 + 310,
      fans: 868,
      net: 51_200 + 12_200 + 24_900,
      visitsSince: null,
    });
    const missing = { ...MONTH, lanes: [lane({}), lane({ places: ['story_daily'], netMinor: null })] };
    expect(headsOf(missing, laneViews(missing)).net).toBeNull();
  });
});

describe('verdictOf', () => {
  it('names the best by the hour, against the next one', () => {
    const verdict = verdictOf(MONTH);
    expect(verdict.title).toBe('Instagram rapporte le plus');
    expect(verdict.strong).toBe('18\u00a0€');
    expect(verdict.text).toBe('l’heure, contre 10\u00a0€ pour Telegram et les réseaux qui y mènent.');
  });

  it('asks for what is missing instead of naming a winner', () => {
    const asks = (
      ['unplaced', 'minimum_missing', 'too_early', 'net_missing', 'single', 'no_links'] as const
    ).map((state) => verdictOf({ ...MONTH, answer: { state } }).ask);
    expect(asks).toEqual(['place', 'minimum', 'minimum', null, null, null]);
    expect(verdictOf({ ...MONTH, answer: { state: 'hours_missing', sources: ['telegram'] } }).gesture).toBe(
      'Noter tes heures',
    );
  });
});

describe('findingsOf', () => {
  it('points at the page people leave, against the best one', () => {
    expect(
      findingsOf(MONTH, lanes).map((one) =>
        one.kind === 'weak' ? [one.lane.name, one.best.name] : one.kind,
      ),
    ).toEqual([['X', 'Instagram, stories'], 'unused']);
  });

  it('says nothing of a page a few people saw', () => {
    const few = { ...MONTH, redirects: [], lanes: [lane({}), lane({ places: ['x'], visits: 9, clicks: 1 })] };
    expect(findingsOf(few, laneViews(few))).toEqual([]);
    expect(shareBounds(1, 9).high).toBeGreaterThan(0.4);
  });

  it('puts clicks nobody follows first', () => {
    const [first] = MONTH.redirects;
    if (first === undefined) throw new Error('no redirect');
    const lost = { ...MONTH, redirects: [{ ...first, leadsTo: { kind: 'unknown' as const } }] };
    expect(findingsOf(lost, laneViews(lost))[0]?.kind).toBe('lost');
    expect(freeLinks(lost).map(({ name }) => name)).toEqual(['Bio', 'Stories', 'Canal']);
  });
});

describe('what the figures rest on', () => {
  it('compares the clicks and the arrivals of the same days', () => {
    expect(agreementOf(MONTH)).toMatchObject({ percent: 96, agrees: true, clicks: 2_180, arrived: 2_100 });
    expect(agreementOf({ ...MONTH, lanes: [lane({ arrivedSinceRead: 700 })] })?.agrees).toBe(false);
    expect(agreementOf({ ...MONTH, lanes: [] })).toBeNull();
  });

  it('calls a reading late past three hours', () => {
    expect(isLate(MONTH.readAt, NOW)).toBe(false);
    expect(isLate('2026-11-30T10:00:00.000Z', NOW)).toBe(true);
    expect(isLate(null, NOW)).toBe(false);
  });
});

describe('who enters her channel (ADR 0206 § 9)', () => {
  const rowsOf = (read: typeof MONTH, name: string) =>
    laneViews(read).find((one) => one.name === name)?.tips.before.rows ?? [];
  const entries = [
    { place: 'x' as const, address: 'https://t.me/+a', from: MONTH.span.from, joined: 61 },
    { place: 'threads' as const, address: 'https://t.me/+b', from: MONTH.span.from, joined: 97 },
  ];

  it('says it beside the clicks of each network, with the day it starts when it is a later one', () => {
    expect(rowsOf(MONTH, 'X')).toContainEqual(['Entrés dans le canal', '61']);
    expect(rowsOf(MONTH, 'Threads')).toContainEqual([
      'Entrés dans le canal depuis le 12\u00a0novembre',
      '97',
    ]);
    expect(rowsOf({ ...MONTH, channelArrivals: [] }, 'X').map(([word]) => word)).toEqual([
      'Visites',
      'Clics vers le canal',
    ]);
  });

  it('adds them up only when every network is counted over the same days', () => {
    const words = (read: typeof MONTH) => rowsOf(read, 'Canal Telegram').map(([, value]) => value);
    expect(words({ ...MONTH, channelArrivals: entries })).toEqual(['224', '158']);
    expect(words({ ...MONTH, channelArrivals: entries.slice(0, 1) })).toEqual(['224']);
    expect(words(MONTH)).toEqual(['224']);
  });

  it('lists the networks counted, the most entered first, then those to count', () => {
    expect(doorsOf(MONTH).map(({ place, entered, since }) => [place, entered, since])).toEqual([
      ['threads', 97, '2026-11-12'],
      ['x', 61, null],
      ['tiktok', null, null],
    ]);
    expect(doorsOf({ ...MONTH, channelArrivals: null }).every(({ entered }) => entered === null)).toBe(true);
  });
});

describe('boosts', () => {
  it('sets those to come apart, the last one over first', () => {
    const { ahead, over } = boostsOf(MONTH.boosts, TODAY);
    expect(ahead.map(({ kind }) => kind)).toEqual(['stories']);
    expect(over.map(({ kind }) => kind)).toEqual(['discover', 'feed']);
  });
});

describe('when they come', () => {
  it('names the evening only with enough clicks', () => {
    const evening = MONTH.sources[0]?.clicksByHour ?? [];
    expect(clickPeak(evening, 40)).toEqual({ from: 20, to: 23 });
    expect(clickPeak(evening, null)).toBeNull();
    expect(
      clickPeak(
        evening.map(() => 10),
        40,
      ),
    ).toBeNull();
  });

  it('names the week-end, a day, or nothing', () => {
    expect(weekdayPeak([2, 2, 2, 2, 2, 5, 4], 80, 40)).toBe('le week-end');
    expect(weekdayPeak([2, 6, 2, 2, 2, 2, 2], 80, 40)).toBe('le mardi');
    expect(weekdayPeak([2, 2, 2, 2, 2, 2, 2], 80, 40)).toBeNull();
    expect(weekdayPeak([2, 6, 2, 5.9, 2, 2, 2], 80, 40)).toBeNull();
    expect(weekdayPeak([2, 6, 2, 2, 2, 2, 2], 12, 40)).toBeNull();
  });

  it('lists what shares the channel’s hours', () => {
    expect(feedersOf(MONTH)).toBe('X, Threads et le canal');
  });
});
