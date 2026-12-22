import { newId, PlatformAccountIdSchema, TeamMemberIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { salesFeedTimeZone } from '../sale-days';
import {
  afterSaleOf,
  isDepositCandidate,
  refundsArrived,
  refundsListed,
  refundsOfDay,
  ringsWhenRecorded,
  SALE_RING_WINDOW_MS,
  salesTotals,
  type TotalsLine,
} from '../sales-totals';

// Everything below is invented (ADR 0010).
const ACCOUNT = newId(PlatformAccountIdSchema);
const THEO = newId(TeamMemberIdSchema);
const OCTOBER = { from: '2026-10-01', to: '2026-10-31' };

function line(overrides: Partial<TotalsLine> & Pick<TotalsLine, 'platformSaleId'>): TotalsLine {
  return {
    platform: 'reveal',
    platformAccountId: ACCOUNT,
    event: 'sale',
    saleType: 'ppv',
    currency: 'EUR',
    occurredAt: new Date('2026-10-20T10:00:00Z'),
    grossInclVat: 1200,
    grossExclVat: 1000,
    net: 800,
    agency: 300,
    creator: 500,
    seller: { kind: 'member', memberId: THEO },
    ...overrides,
  };
}

describe('sales totals (CRM-04)', () => {
  it('sums a day per kind and seller, a refund taken off its sale’s day and counted with its sale’s seller', () => {
    const totals = salesTotals(
      [
        line({ platformSaleId: 'sale_1' }),
        line({ platformSaleId: 'sale_2', occurredAt: new Date('2026-10-20T11:00:00Z') }),
        line({ platformSaleId: 'sale_3', seller: { kind: 'agent' } }),
        line({ platformSaleId: 'sale_4', saleType: 'tip', seller: { kind: 'none' } }),
        // Refunded in November, by a chatter linked elsewhere since: still the 20th of October, still Théo's.
        line({
          platformSaleId: 'sale_2',
          event: 'refund',
          occurredAt: new Date('2026-11-02T09:00:00Z'),
          seller: { kind: 'unlinked' },
        }),
      ],
      OCTOBER,
    );
    expect(totals).toEqual({
      ...OCTOBER,
      refundsWithoutSale: 0,
      rows: [
        {
          day: '2026-10-20',
          platform: 'reveal',
          platformAccountId: ACCOUNT,
          currency: 'EUR',
          saleType: 'ppv',
          seller: { kind: 'agent' },
          sales: 1,
          refunds: 0,
          grossInclVatMinor: 1200,
          grossExclVatMinor: 1000,
          netMinor: 800,
          agencyMinor: 300,
          creatorMinor: 500,
        },
        {
          day: '2026-10-20',
          platform: 'reveal',
          platformAccountId: ACCOUNT,
          currency: 'EUR',
          saleType: 'ppv',
          seller: { kind: 'member', memberId: THEO },
          sales: 2,
          refunds: 1,
          grossInclVatMinor: 1200,
          grossExclVatMinor: 1000,
          netMinor: 800,
          agencyMinor: 300,
          creatorMinor: 500,
        },
        {
          day: '2026-10-20',
          platform: 'reveal',
          platformAccountId: ACCOUNT,
          currency: 'EUR',
          saleType: 'tip',
          seller: { kind: 'none' },
          sales: 1,
          refunds: 0,
          grossInclVatMinor: 1200,
          grossExclVatMinor: 1000,
          netMinor: 800,
          agencyMinor: 300,
          creatorMinor: 500,
        },
      ],
    });
  });

  it('reads the day in the platform’s zone, keeps each currency apart and leaves the days out of the range', () => {
    const totals = salesTotals(
      [
        // 23:30 UTC on 30/09: the 1st of October in Paris. 22:30 UTC on 31/10: the 1st of November.
        line({ platformSaleId: 'sale_first', occurredAt: new Date('2026-09-30T23:30:00Z') }),
        line({ platformSaleId: 'sale_out', occurredAt: new Date('2026-10-31T23:30:00Z') }),
        line({ platformSaleId: 'sale_usd', currency: 'USD', occurredAt: new Date('2026-10-01T09:00:00Z') }),
        // The refund of a sale out of the range is out of it too, whatever its own day.
        line({ platformSaleId: 'sale_out', event: 'refund', occurredAt: new Date('2026-10-31T23:50:00Z') }),
      ],
      OCTOBER,
    );
    expect(totals.rows.map((row) => [row.day, row.currency, row.sales])).toEqual([
      ['2026-10-01', 'EUR', 1],
      ['2026-10-01', 'USD', 1],
    ]);
  });

  it('counts apart a refund of the range whose sale is older than the register, in no row', () => {
    const totals = salesTotals(
      [
        line({ platformSaleId: 'sale_old', event: 'refund', occurredAt: new Date('2026-10-05T09:00:00Z') }),
        line({ platformSaleId: 'sale_older', event: 'refund', occurredAt: new Date('2026-09-05T09:00:00Z') }),
      ],
      OCTOBER,
    );
    expect(totals).toEqual({ ...OCTOBER, rows: [], refundsWithoutSale: 1 });
  });

  it('refuses a platform without a sales feed’s zone', () => {
    expect(salesFeedTimeZone('reveal')).toBe('Europe/Paris');
    expect(salesFeedTimeZone('onlyfans')).toBeNull();
    expect(() => salesTotals([line({ platformSaleId: 'sale_of', platform: 'onlyfans' })], OCTOBER)).toThrow();
  });
});

describe('the ring of a sale (CRM-04)', () => {
  const at = new Date('2026-11-03T10:00:00Z');
  const ago = (ms: number) => new Date(at.getTime() - ms);

  it('rings a sale recorded less than fifteen minutes after it happened, never a later one nor a refund', () => {
    expect(SALE_RING_WINDOW_MS).toBe(15 * 60_000);
    expect(ringsWhenRecorded({ event: 'sale', occurredAt: ago(SALE_RING_WINDOW_MS - 1) }, at)).toBe(true);
    expect(ringsWhenRecorded({ event: 'sale', occurredAt: ago(SALE_RING_WINDOW_MS) }, at)).toBe(false);
    expect(ringsWhenRecorded({ event: 'refund', occurredAt: ago(1000) }, at)).toBe(false);
    // A platform's clock a little ahead: still fresh.
    expect(ringsWhenRecorded({ event: 'sale', occurredAt: new Date(at.getTime() + 5000) }, at)).toBe(true);
  });
});

describe('the sale that wakes his conversation (ADR 0156 § 2)', () => {
  it('is a step he bought or a tip, nothing else', () => {
    expect(afterSaleOf({ type: 'ppv' })).toBe('ppv');
    expect(afterSaleOf({ type: 'tip' })).toBe('tip');
    for (const type of [
      'subscription',
      'renewal',
      'mass_dm',
      'payment_link',
      'paid_message',
      'other',
    ] as const)
      expect(afterSaleOf({ type })).toBeNull();
  });
});

describe('a line read as a possible deposit (ADR 0159 § 5)', () => {
  const tip = { type: 'tip', event: 'sale', status: 'paid', platformFanId: 'fan-demo' } as const;
  it('is a paid tip of a known fan, or its refund', () => {
    expect(isDepositCandidate(tip)).toBe(true);
    expect(isDepositCandidate({ ...tip, event: 'refund', status: 'refunded' })).toBe(true);
  });
  it('is never a tip without an account, unpaid, nor another kind of sale', () => {
    expect(isDepositCandidate({ ...tip, platformFanId: null })).toBe(false);
    expect(isDepositCandidate({ ...tip, status: 'refund_asked' })).toBe(false);
    expect(isDepositCandidate({ ...tip, type: 'ppv' })).toBe(false);
    expect(isDepositCandidate({ ...tip, type: 'payment_link' })).toBe(false);
  });
});

describe('a day’s refunds by their own day (CRM-04, evening digest)', () => {
  it('keeps the refunds of the day in Paris, whatever their sale’s day, with the sale’s seller, amounts positive', () => {
    const refund = (id: string, at: string, saleAt: string | null, seller: TotalsLine['seller']) => ({
      ...line({ platformSaleId: id, event: 'refund', occurredAt: new Date(at), seller }),
      saleOccurredAt: saleAt === null ? null : new Date(saleAt),
    });
    const refunds = refundsOfDay(
      [
        { ...line({ platformSaleId: 'sale_1' }), saleOccurredAt: null },
        // 23:30 UTC on the 1st is the 2nd in Paris; 22:30 UTC on the 2nd is the 3rd.
        refund('sale_1', '2026-11-01T23:30:00Z', '2026-10-20T10:00:00Z', { kind: 'member', memberId: THEO }),
        refund('sale_2', '2026-11-02T08:00:00Z', '2026-10-25T10:00:00Z', { kind: 'member', memberId: THEO }),
        refund('sale_old', '2026-11-02T09:00:00Z', null, { kind: 'member', memberId: THEO }),
        // Sold at 23:10 UTC on the 1st, the 2nd in Paris: a sale of the day, already off the day's totals.
        refund('sale_bot', '2026-11-02T10:00:00Z', '2026-11-01T23:10:00Z', { kind: 'agent' }),
        refund('sale_late', '2026-11-02T23:30:00Z', '2026-11-02T20:00:00Z', { kind: 'agent' }),
      ],
      '2026-11-02',
    );
    expect(refunds).toEqual({
      day: '2026-11-02',
      rows: [
        expect.objectContaining({
          seller: { kind: 'agent' },
          sale: 'same_day',
          refunds: 1,
          grossInclVatMinor: 1200,
        }),
        expect.objectContaining({
          seller: { kind: 'member', memberId: THEO },
          sale: 'earlier_day',
          refunds: 2,
          grossInclVatMinor: 2400,
          netMinor: 1600,
          agencyMinor: 600,
          creatorMinor: 1000,
        }),
        expect.objectContaining({
          seller: { kind: 'member', memberId: THEO },
          sale: 'not_in_register',
          refunds: 1,
          grossInclVatMinor: 1200,
        }),
      ],
    });
  });
});

describe('the refunds one by one (ADR 0092 § 4)', () => {
  const refund = (id: string, at: string, saleAt: string | null) => ({
    ...line({ platformSaleId: id, event: 'refund', occurredAt: new Date(at) }),
    saleOccurredAt: saleAt === null ? null : new Date(saleAt),
  });

  it('keeps the refunds the totals take off, on their sale’s day or their own without one, the latest first', () => {
    const listed = refundsListed(
      [
        { ...line({ platformSaleId: 'sale_1' }), saleOccurredAt: null },
        // Sold in October, refunded in November: a refund of October.
        refund('sale_1', '2026-11-03T10:00:00Z', '2026-10-20T10:00:00Z'),
        // 22:30 UTC on the 30th of September is the 1st of October in Paris.
        refund('sale_2', '2026-10-02T10:00:00Z', '2026-09-30T22:30:00Z'),
        // Sold in September: not October's.
        refund('sale_3', '2026-10-02T11:00:00Z', '2026-09-29T10:00:00Z'),
        // Its sale older than the register: on its own day.
        refund('sale_old', '2026-10-10T10:00:00Z', null),
        refund('sale_nov', '2026-11-01T10:00:00Z', null),
      ],
      OCTOBER,
    );
    expect(listed.map((one) => [one.refundedAt.toISOString(), one.saleOccurredAt === null])).toEqual([
      ['2026-11-03T10:00:00.000Z', false],
      ['2026-10-10T10:00:00.000Z', true],
      ['2026-10-02T10:00:00.000Z', false],
    ]);
    expect(listed[0]).toMatchObject({ grossInclVatMinor: 1200, seller: { kind: 'member', memberId: THEO } });
  });

  it('gives the refunds that arrived in the days, whatever their sale’s day, with the parts they take back', () => {
    const arrived = refundsArrived(
      [
        { ...line({ platformSaleId: 'sale_1' }), saleOccurredAt: null },
        // Sold in October, refunded in November: it did not arrive in October.
        refund('sale_1', '2026-11-03T10:00:00Z', '2026-10-20T10:00:00Z'),
        // Sold in September, refunded in October: it arrived in October. 22:30 UTC is the next day in Paris.
        refund('sale_2', '2026-10-02T10:00:00Z', '2026-09-29T22:30:00Z'),
        // 22:30 UTC on the 30th of September is the 1st of October in Paris, for the refund too.
        refund('sale_3', '2026-09-30T22:30:00Z', '2026-09-12T10:00:00Z'),
        refund('sale_old', '2026-10-10T10:00:00Z', null),
      ],
      OCTOBER,
    );
    expect(arrived.map((one) => [one.refundedAt.toISOString(), one.saleDay])).toEqual([
      ['2026-10-10T10:00:00.000Z', null],
      ['2026-10-02T10:00:00.000Z', '2026-09-30'],
      ['2026-09-30T22:30:00.000Z', '2026-09-12'],
    ]);
    expect(arrived[1]).toMatchObject({ grossInclVatMinor: 1200, agencyMinor: 300, creatorMinor: 500 });
  });
});
