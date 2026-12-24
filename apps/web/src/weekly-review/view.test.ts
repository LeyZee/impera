import { CreatorIdSchema, TeamMemberIdSchema, type WeekChatter } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  addDays,
  againstObjective,
  aheadHolds,
  aheadLines,
  bandLabels,
  centsOf,
  change,
  changeText,
  deliveryOf,
  lyahAgainstTeam,
  perHour,
  readyDay,
  shiftsSaid,
  weekSpan,
} from './view';

/* Invented figures (CLAUDE.md § 8 bis). */
const plain = (text: string): string => text.replace(/[\u00a0\u202f]/gu, ' ');

describe('« Ta semaine » in words (ADR 0194)', () => {
  it('names a week from Monday to Sunday, across a month too, and the Monday it was ready', () => {
    expect(weekSpan('2026-12-07')).toBe('7 au 13 décembre');
    expect(weekSpan('2026-11-30')).toBe('30 novembre au 6 décembre');
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(readyDay('2026-12-07')).toBe('Lundi 14/12');
  });

  it('puts the week against its objective, never without one', () => {
    expect(againstObjective(6_170, 7_030)).toEqual({ percent: 88, missingMinor: 860 });
    expect(againstObjective(7_310, 7_030)).toEqual({ percent: 104, missingMinor: 0 });
    expect(againstObjective(6_170, null)).toBeNull();
    expect(change(107, 100)).toBe(7);
    expect(change(5, 0)).toBeNull();
    expect(plain(changeText(-8))).toBe('−8 %');
  });

  it('reads an hour of shift in cents, nothing without a minute', () => {
    expect(perHour(2_730, 610)).toBe(269);
    expect(perHour(null, 610)).toBeNull();
    expect(perHour(2_730, 0)).toBeNull();
  });

  it('counts her rate on time over the closed weeks that asked her something', () => {
    const weeks = [
      { week: '2026-11-23', outcome: 'on_time' as const, missing: {} },
      { week: '2026-11-30', outcome: 'late' as const, missing: {} },
      { week: '2026-12-07', outcome: 'missing' as const, missing: {} },
      { week: '2026-12-14', outcome: null, missing: {} },
    ];
    const read = deliveryOf(weeks, '2026-12-07');
    expect(read.week?.outcome).toBe('missing');
    expect([read.onTimePercent, read.counted]).toEqual([33, 3]);
    expect(deliveryOf([], '2026-12-07').onTimePercent).toBeNull();
  });

  it('names the basket bands from his bounds, the last one open', () => {
    const bands = [
      { upToMinor: 700, buyers: 4, revenueMinor: 1_900 },
      { upToMinor: 2_300, buyers: 3, revenueMinor: 4_100 },
      { upToMinor: null, buyers: 1, revenueMinor: 3_700 },
    ];
    expect(bandLabels(bands).map(plain)).toEqual(['Jusqu’à 7 €', '7 € à 23 €', 'Plus de 23 €']);
    expect(centsOf('23,50 €')).toBe(2_350);
    expect(centsOf('7')).toBe(700);
    expect(centsOf('sept')).toBeNull();
  });

  it('puts Lyah against the team per fan, and her cost per sale', () => {
    const creator = (
      aiFans: number,
      aiSales: number,
      aiCount: number,
      humanFans: number,
      humanSales: number,
    ) => ({
      creatorId: CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000001'),
      ai: { conversations: aiFans, sales: aiCount, salesEurMinor: aiSales },
      human: { conversations: humanFans, sales: 1, salesEurMinor: humanSales },
      aiCostEurMinor: 130,
    });
    const read = lyahAgainstTeam({
      from: '2026-12-06T23:00:00.000Z',
      to: '2026-12-13T23:00:00.000Z',
      creators: [creator(10, 5_410, 4, 3, 2_130)],
      dollarsUnconverted: false,
    });
    expect(read.ai).toEqual({ perFanMinor: 541, costPerSaleMinor: 33, salesMinor: 5_410 });
    expect(read.human).toEqual({ perFanMinor: 710, salesMinor: 2_130 });
  });

  it('says the week to come in lines that ask an action, nothing for what is fine', () => {
    const nora = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000002');
    const lines = aheadLines(
      {
        toFill: {
          state: 'read',
          data: { creators: [{ creatorId: nora, slots: 1, places: 2, openMinutes: 360 }] },
        },
        stock: { state: 'not_read' },
        scriptsExhausted: { state: 'read', data: { creators: [{ creatorId: nora, conversations: 0 }] } },
      },
      () => 'Nora',
    );
    expect(lines).toMatchObject([
      { title: 'Nora', text: '2 places sans chatteur sur 1 créneau', to: 'planning', creatorId: nora },
    ]);
  });

  it('sums the shifts by what went wrong first, never by who', () => {
    const shift = (shifts: number, late: number, missed: number): WeekChatter => ({
      memberId: TeamMemberIdSchema.parse('0199f2a0-0000-7000-8000-00000000d001'),
      netEurMinor: null,
      commissionMinor: null,
      minutes: 0,
      lateMinutes: 0,
      shifts,
      late,
      missed,
    });
    expect(shiftsSaid([shift(3, 1, 0), shift(2, 1, 1)])).toBe('1 shift pas pris');
    expect(shiftsSaid([shift(3, 1, 0), shift(2, 1, 0)])).toBe('2 shifts en retard');
    expect(shiftsSaid([shift(3, 0, 0)])).toBe('3 shifts à l’heure');
    expect(shiftsSaid([])).toBe('aucun shift');
  });
});

describe('what holds in the week ahead', () => {
  const nothing = { state: 'not_read' } as const;

  it('names only the parts that were read', () => {
    expect(
      aheadHolds({
        toFill: { state: 'read', data: { creators: [] } },
        stock: nothing,
        scriptsExhausted: { state: 'read', data: { creators: [] } },
      }),
    ).toBe('Planning rempli, scripts disponibles.');
    expect(
      aheadHolds({ toFill: nothing, stock: { state: 'read', data: [] }, scriptsExhausted: nothing }),
    ).toBe('Coffres au niveau.');
    expect(aheadHolds({ toFill: nothing, stock: nothing, scriptsExhausted: nothing })).toBeNull();
  });
});
