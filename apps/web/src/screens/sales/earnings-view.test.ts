import { describe, expect, it } from 'vitest';

import { daysOf, kindsOf, pathOf, periodName, refundOf, shareText } from './earnings-view';

describe('periodName (CR-04)', () => {
  it('names a day, a fortnight and a month as she reads them', () => {
    expect(periodName({ period: 'day', from: '2026-11-03', to: '2026-11-03' }, '2026-11-03')).toBe(
      'Aujourd’hui',
    );
    expect(periodName({ period: 'day', from: '2026-11-02', to: '2026-11-02' }, '2026-11-03')).toBe('Hier');
    expect(periodName({ period: 'fortnight', from: '2026-10-01', to: '2026-10-15' }, '2026-11-03')).toBe(
      '1er – 15 oct.',
    );
    expect(periodName({ period: 'fortnight', from: '2026-10-16', to: '2026-10-31' }, '2026-11-03')).toBe(
      '16 – 31 oct.',
    );
    expect(periodName({ period: 'month', from: '2026-10-01', to: '2026-10-31' }, '2026-11-03')).toBe(
      'octobre 2026',
    );
  });
});

describe('the path of her sales (ADR 0157)', () => {
  it('cuts what her fans paid into the VAT, Reveal, the agency and her, from Reveal’s own steps', () => {
    expect(
      pathOf({
        grossInclVatMinor: 6000,
        grossExclVatMinor: 5000,
        netMinor: 4000,
        agencyMinor: 1550,
        creatorMinor: 2450,
      }).map((step) => [step.part, step.minor]),
    ).toEqual([
      ['vat', 1000],
      ['platform', 1000],
      ['agency', 1550],
      ['creator', 2450],
    ]);
  });

  it('says a share as she reads it, a dash without one', () => {
    expect(shareText(7000).replace(/\s/gu, ' ')).toBe('70 %');
    expect(shareText(6667).replace(/\s/gu, ' ')).toBe('66,7 %');
    expect(shareText(null)).toBe('–');
  });

  const line = (
    saleType: 'ppv' | 'mass_dm' | 'tip',
    creatorMinor: number,
    event: 'sale' | 'refund' = 'sale',
  ) => ({
    occurredAt: '2026-11-03T10:00:00.000Z',
    saleDay: '2026-11-03',
    event,
    saleType,
    currency: 'EUR' as const,
    grossInclVatMinor: 0,
    grossExclVatMinor: 0,
    netMinor: 0,
    agencyMinor: 0,
    creatorMinor,
    shareOfNetBp: null,
    fanName: null,
  });
  const total = (creatorMinor: number) => ({
    currency: 'EUR' as const,
    sales: 3,
    refunds: 1,
    grossInclVatMinor: 0,
    grossExclVatMinor: 0,
    netMinor: 0,
    agencyMinor: 0,
    creatorMinor,
    shareOfNetBp: null,
    agencyShareOfNetBp: null,
    shareOfPaidBp: null,
  });

  it('cuts her part by what was sold, only when the parts add up to it', () => {
    const lines = [line('ppv', 900), line('mass_dm', 300), line('ppv', 200, 'refund'), line('tip', 500)];
    const read = { lines, linesOmitted: 0, totals: [total(1500)] };
    expect(kindsOf(read)?.parts.map((part) => [part.label, part.minor])).toEqual([
      ['Messages débloqués', 1000],
      ['Abonnements', 0],
      ['Pourboires', 500],
      ['Le reste', 0],
    ]);
    // Older sales left out of the answer, or parts that miss her part: no ring rather than a false one.
    expect(kindsOf({ ...read, linesOmitted: 4 })).toBeNull();
    expect(kindsOf({ ...read, totals: [total(1600)] })).toBeNull();
    expect(kindsOf({ ...read, lines: [line('ppv', 200, 'refund'), line('tip', 1700)] })).toBeNull();
  });

  it('gives every day of the period up to today, a day without a sale at nothing', () => {
    const read = {
      from: '2026-11-01',
      to: '2026-11-30',
      totals: [total(700)],
      days: [{ day: '2026-11-02', currency: 'EUR' as const, creatorMinor: 700 }],
    };
    expect(daysOf(read, '2026-11-03').map((one) => [one.day, one.minor])).toEqual([
      ['2026-11-01', 0],
      ['2026-11-02', 700],
      ['2026-11-03', 0],
    ]);
  });

  it('ties a refund to the day of its sale when it is another', () => {
    const refund = {
      event: 'refund' as const,
      occurredAt: '2026-11-03T11:40:00.000Z',
      saleDay: '2026-11-02',
    };
    expect(refundOf(refund, '2026-11-03')).toBe('d’une vente du 2 nov.');
    expect(refundOf({ ...refund, saleDay: '2026-11-03' }, '2026-11-03')).toBeNull();
    expect(refundOf({ ...refund, event: 'sale' }, '2026-11-03')).toBeNull();
  });
});
