import type { CreatorMorning } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { hourOn, shiftDay } from '../clock';
import {
  creatorMorning,
  creatorMorningMessage,
  morningRange,
  type CreatorMorningFacts,
} from '../creator-morning';
import { CREATOR_MORNING_ON, creatorRing, isCreatorReady, nextMorningAt } from '../settings';

/** Invented figures only (ADR 0010). Tuesday 22 December is yesterday. */
const TODAY = '2026-12-23';
type Row = CreatorMorningFacts['rows'][number];
const row = (day: string, creatorMinor: number, patch: Partial<Row> = {}): Row => ({
  day,
  currency: 'EUR',
  saleType: 'ppv',
  sales: 1,
  creatorMinor,
  ...patch,
});
const facts = (rows: readonly Row[], patch: Partial<CreatorMorningFacts> = {}): CreatorMorningFacts => ({
  today: TODAY,
  complete: true,
  lastReadAt: '2026-12-23T07:50:00.000Z',
  since: '2026-10-01',
  rows,
  ...patch,
});
const morning = (rows: readonly Row[], patch: Partial<CreatorMorningFacts> = {}): CreatorMorning => {
  const read = creatorMorning(facts(rows, patch));
  if (read === null) throw new Error('no morning');
  return read;
};
const PARIS = 'Europe/Paris';
/** 9:02 in Paris. */
const NOW = new Date('2026-12-23T08:02:00Z');
const say = (read: CreatorMorning, storyWaits = false, now = NOW) => {
  const message = creatorMorningMessage(read, { storyWaits, now, timeZone: PARIS });
  return message === null
    ? null
    : [message.title, message.body ?? null].map((one) => one?.replace(/\s/gu, ' ') ?? null);
};
/** A better day earlier in the month, so that yesterday is an ordinary one. */
const BETTER = row('2026-12-05', 9_000);
/** November far above, so that no month is passed. */
const NOVEMBER = row('2026-11-20', 900_000);

describe('creatorMorning', () => {
  it('reads yesterday: her part, what she sold, eight days, the same day before', () => {
    const read = morning([
      row('2026-12-08', 1_000),
      row('2026-12-15', 2_400),
      row('2026-12-22', 2_000, { sales: 2 }),
      row('2026-12-22', 1_300, { saleType: 'tip' }),
      row(TODAY, 1_200),
      BETTER,
    ]);
    expect(read).toMatchObject({
      day: '2026-12-22',
      complete: true,
      currency: 'EUR',
      creatorMinor: 3_300,
      sold: [
        { saleType: 'ppv', count: 2 },
        { saleType: 'tip', count: 1 },
      ],
      // (0 + 0 + 1 000 + 2 400) / 4: a Tuesday without a sale counts.
      usualMinor: 850,
      bestOfMonth: false,
      sinceMidnightMinor: 1_200,
    });
    expect(read.days).toHaveLength(8);
    expect(read.days[0]).toEqual({ day: '2026-12-15', creatorMinor: 2_400 });
  });

  it('compares with nothing while yesterday is not read to its end, nor with one week alone', () => {
    const rows = [row('2026-12-15', 100), row('2026-12-22', 5_000)];
    expect(morning(rows, { complete: false })).toMatchObject({ usualMinor: null, bestOfMonth: false });
    expect(morning(rows, { since: '2026-12-10' }).usualMinor).toBeNull();
    expect(morning(rows, { since: '2026-12-08' }).usualMinor).toBe(50);
  });

  it('is null before her register begins', () => {
    expect(creatorMorning(facts([], { since: null }))).toBeNull();
    expect(creatorMorning(facts([row(TODAY, 100)], { since: TODAY }))).toBeNull();
  });

  it('says a best day only once the month has a week behind it', () => {
    const rows = [row('2026-12-10', 1_000), row('2026-12-22', 1_001)];
    expect(morning(rows).bestOfMonth).toBe(true);
    expect(morning([...rows, row('2026-12-11', 1_001)]).bestOfMonth).toBe(false);
    expect(morning(rows, { since: '2026-12-18' }).bestOfMonth).toBe(false);
    expect(
      morning([row('2026-12-02', 5_000), row('2026-12-03', 6_000)], { today: '2026-12-04' }).bestOfMonth,
    ).toBe(false);
  });

  it('says the day her month passed the one before, that day only', () => {
    const rows = [row('2026-11-15', 5_000), row('2026-12-05', 4_000), row('2026-12-22', 2_000)];
    expect(morning(rows).passedLastMonth).toBe(true);
    expect(morning([...rows, row('2026-12-06', 1_500)]).passedLastMonth).toBe(false);
    // November only half read, or without a sale: nothing to pass.
    expect(morning(rows, { since: '2026-11-15' }).passedLastMonth).toBe(false);
    expect(morning(rows.slice(1)).passedLastMonth).toBe(false);
  });

  it('never adds two currencies up', () => {
    const read = morning([row('2026-12-22', 3_000), row('2026-12-22', 500, { currency: 'USD' })]);
    expect(read).toMatchObject({
      currency: 'EUR',
      creatorMinor: 3_000,
      sold: [{ saleType: 'ppv', count: 2 }],
    });
  });

  it('reads from the month before yesterday’s', () => {
    expect(morningRange(TODAY)).toEqual({ from: '2026-11-01', to: TODAY });
    expect(morningRange('2026-12-01')).toEqual({ from: '2026-10-01', to: '2026-12-01' });
  });
});

describe('creatorMorningMessage (table validated 24/12/2026)', () => {
  it('says yesterday, and the night when it sold', () => {
    const rows = [row('2026-12-22', 3_300), BETTER, NOVEMBER];
    expect(say(morning(rows), true)).toEqual(['Hier, 33 € pour toi', null]);
    const night = morning([...rows, row(TODAY, 1_200)]);
    expect(say(night)).toEqual(['Hier, 33 € pour toi', 'Et cette nuit, déjà 12 € de plus.']);
    expect(say(night, false, new Date('2026-12-23T14:02:00Z'))?.[1]).toBe(
      'Et aujourd’hui, déjà 12 € de plus.',
    );
  });

  it('says a record, then a month passed', () => {
    const best = [row('2026-12-10', 1_000), row('2026-12-22', 5_800), NOVEMBER];
    expect(say(morning(best))).toEqual(['Ta meilleure journée de décembre', '58 € pour toi hier. Bravo.']);
    const passed = [row('2026-11-15', 5_000), row('2026-12-22', 5_800)];
    expect(say(morning(passed))).toEqual(['Tu as déjà dépassé novembre', 'Et le mois n’est pas fini.']);
  });

  it('stays quiet about an empty day, unless her story waits', () => {
    const calm = morning([NOVEMBER]);
    expect(say(calm)).toBeNull();
    expect(say(calm, true)).toEqual(['Un jour calme hier', 'Aujourd’hui, pense à ta story.']);
    expect(say(morning([NOVEMBER, row(TODAY, 1_200)]))).toEqual([
      'Un jour calme hier',
      'Et cette nuit, déjà 12 € pour toi.',
    ]);
  });

  it('gives no figure while the sales are still being read', () => {
    const late = morning([row('2026-12-22', 3_300)], { complete: false });
    expect(say(late, true)).toEqual(['Ton bilan d’hier arrive', 'Aujourd’hui, pense à ta story.']);
    expect(say(late)).toBeNull();
  });

  it('never says zero, less, nor her month’s total', () => {
    const texts = [
      morning([NOVEMBER]),
      morning([row('2026-12-22', 100), row('2026-12-15', 9_000), NOVEMBER]),
      morning([row('2026-11-15', 5_000), row('2026-12-22', 5_800)]),
    ].flatMap((one) => say(one, true) ?? []);
    expect(texts.join(' ')).not.toMatch(/\b0 €|moins|108/u);
  });
});

describe('her hour', () => {
  const account = { settings: CREATOR_MORNING_ON, seenDay: null, timeZone: PARIS };

  it('keeps the card until she closes it, even with the ring off', () => {
    expect(isCreatorReady(account, TODAY, 8)).toBe(false);
    expect(isCreatorReady(account, TODAY, 22)).toBe(true);
    const off = { ...account, settings: { enabled: false, hour: 9 } };
    expect(isCreatorReady(off, TODAY, 9)).toBe(true);
    expect(creatorRing(off, TODAY, 9)).toBe('no');
    expect(isCreatorReady({ ...account, seenDay: shiftDay(TODAY, -1) }, TODAY, 9)).toBe(false);
    expect(isCreatorReady({ ...account, seenDay: shiftDay(TODAY, -2) }, TODAY, 9)).toBe(true);
  });

  it('rings within three hours, the last of them named, never into the next day', () => {
    expect([8, 9, 10, 11, 12].map((hour) => creatorRing(account, TODAY, hour))).toEqual([
      'no',
      'yes',
      'yes',
      'last',
      'no',
    ]);
    const late = { ...account, settings: { enabled: true, hour: 23 } };
    expect(creatorRing(late, TODAY, 23)).toBe('last');
  });

  it('gives the next morning, never one about to come', () => {
    const next = (now: string) => nextMorningAt(account, new Date(now)).toISOString();
    expect(next('2026-12-23T17:00:00Z')).toBe('2026-12-24T08:00:00.000Z');
    // 2 h at night: this very morning. 7 h: tomorrow's.
    expect(next('2026-12-23T01:00:00Z')).toBe('2026-12-23T08:00:00.000Z');
    expect(next('2026-12-23T06:00:00Z')).toBe('2026-12-24T08:00:00.000Z');
  });

  it('strikes on the wall clock the day the time changes', () => {
    expect(hourOn('2026-03-29', 9, PARIS).toISOString()).toBe('2026-03-29T07:00:00.000Z');
    expect(hourOn('2026-10-25', 9, PARIS).toISOString()).toBe('2026-10-25T08:00:00.000Z');
  });
});
