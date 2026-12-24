import { CUSTOM_DETAIL_MAX, CustomDetailsSchema, emptyCustomPriceGrid } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { detailsOf, gridQuote, hereOnly, hourWords, shownQuote, startsIn } from '../ticket';

/* Invented prices, hours and words only (ADR 0010). */
const at = (iso: string) => new Date(iso);
const part = (from: string, to: string) => ({
  startsAt: at(`2030-01-10T${from}:00Z`),
  endsAt: at(`2030-01-10T${to}:00Z`),
});
const iso = (hour: string, day = '10') => `2030-01-${day}T${hour}:00.000Z`;

describe('where a cam of a ticket fits (ADR 0208)', () => {
  it('starts every half hour, as long as it ends inside', () => {
    expect(startsIn([part('18:15', '20:00')], 60)).toEqual([
      { from: iso('18:15'), to: iso('20:00'), starts: [iso('18:15'), iso('18:45')] },
    ]);
  });

  it('leaves out a part too short for it, two hours or more included', () => {
    expect(startsIn([part('18:00', '19:30'), part('20:00', '23:00')], 120)).toEqual([
      { from: iso('20:00'), to: iso('23:00'), starts: [iso('20:00'), iso('20:30'), iso('21:00')] },
    ]);
  });

  it('never proposes a day she is away, even when only its end falls on it', async () => {
    const days = [{ from: iso('22:00'), to: iso('01:00', '11'), starts: [iso('22:00'), iso('22:30')] }];
    // Away on the 11th in Paris, which begins at 23:00 UTC.
    const away = (day: Date) => Promise.resolve(day >= at(iso('23:00')));
    expect(await hereOnly(days, 60, 'Europe/Paris', away)).toEqual([{ ...days[0], starts: [iso('22:00')] }]);
    expect(await hereOnly(days, 60, 'Europe/Paris', () => Promise.resolve(true))).toEqual([]);
  });
});

describe('her grid’s word on a ticket', () => {
  const empty = emptyCustomPriceGrid();
  const grid = {
    ...empty,
    formats: empty.formats.map((line) =>
      line.format === 'photo'
        ? { ...line, priceMinor: 700 }
        : line.format === 'video_call_sexual'
          ? { ...line, offered: false }
          : line,
    ),
  };

  it('counts each photo, says no for what she does not do, and nothing it does not know', () => {
    expect(shownQuote(gridQuote(grid, { kind: 'photo', tone: 'soft', count: 3 }))).toEqual({
      declined: false,
      quoteMinor: 2100,
    });
    expect(shownQuote(gridQuote(grid, { kind: 'cam', tone: 'sexual', minutes: 10 }))).toEqual({
      declined: true,
      quoteMinor: null,
    });
    expect(shownQuote(gridQuote(null, { kind: 'photo', tone: 'soft', count: 1 }))).toEqual({
      declined: false,
      quoteMinor: null,
    });
  });
});

describe('the same ticket in the boxes of an order', () => {
  it('is short, says nothing of what does not matter to him, and reads as an order’s', () => {
    const details = detailsOf(
      {
        kind: 'cam',
        minutes: 90,
        startsAt: iso('20:00'),
        tone: 'talk',
        story: 'a'.repeat(600),
        outfit: null,
        main: null,
      },
      hourWords(at(iso('20:00')), 'Europe/Paris'),
    );
    expect(details.what).toHaveLength(CUSTOM_DETAIL_MAX);
    expect(details).toMatchObject({ duration: '90 min', availability: 'jeudi 10 janvier, 21:00' });
    expect(details).not.toHaveProperty('outfit');
    expect(CustomDetailsSchema.safeParse(details).success).toBe(true);
  });
});
