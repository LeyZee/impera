import { describe, expect, it } from 'vitest';

import { ownerSettlesSale } from '../sale-owner-threshold';

// Invented amounts only (CLAUDE.md, rule 8 bis).
describe('ownerSettlesSale', () => {
  it('is off without a threshold: a manager settles every sale', () => {
    expect(ownerSettlesSale({ netMinor: 999_999, currency: 'EUR' }, null, null)).toBe(false);
  });

  it('gives the owner a sale over the threshold, the threshold itself staying with the manager', () => {
    expect(ownerSettlesSale({ netMinor: 1_001, currency: 'EUR' }, 1_000, null)).toBe(true);
    expect(ownerSettlesSale({ netMinor: 1_000, currency: 'EUR' }, 1_000, null)).toBe(false);
    expect(ownerSettlesSale({ netMinor: 999, currency: 'EUR' }, 1_000, null)).toBe(false);
  });

  it('reads a refund by its size, whatever its sign', () => {
    expect(ownerSettlesSale({ netMinor: -1_001, currency: 'EUR' }, 1_000, null)).toBe(true);
  });

  it('converts another currency at the rate known, and keeps it for the owner without one', () => {
    // Invented rate: half a euro for one unit.
    expect(ownerSettlesSale({ netMinor: 1_900, currency: 'USD' }, 1_000, 500_000)).toBe(false);
    expect(ownerSettlesSale({ netMinor: 2_100, currency: 'USD' }, 1_000, 500_000)).toBe(true);
    expect(ownerSettlesSale({ netMinor: 10, currency: 'USD' }, 1_000, null)).toBe(true);
  });
});
