import { describe, expect, it } from 'vitest';

import { BenchmarkSettingsSchema, timeBandOf } from './chatter-benchmarks';

// Invented hours: never the agency's own.
const starts = { night: 1, morning: 7, afternoon: 13, evening: 19 };
const settings = { bandStarts: starts, engagedMinFanMessages: 4, topPayers: 2, coverageMinPercent: 70 };

describe('the time bands of the benchmarks', () => {
  it('puts an hour in the band whose start is the latest at or before it, round the clock', () => {
    expect(timeBandOf(1, starts)).toBe('night');
    expect(timeBandOf(6, starts)).toBe('night');
    expect(timeBandOf(7, starts)).toBe('morning');
    expect(timeBandOf(13, starts)).toBe('afternoon');
    expect(timeBandOf(23, starts)).toBe('evening');
    expect(timeBandOf(0, starts)).toBe('evening');
  });

  it('takes a night that starts before midnight', () => {
    const late = { night: 23, morning: 8, afternoon: 12, evening: 18 };
    expect(timeBandOf(23, late)).toBe('night');
    expect(timeBandOf(3, late)).toBe('night');
    expect(timeBandOf(22, late)).toBe('evening');
  });
});

describe('the owner’s settings of the benchmarks', () => {
  it('accepts four bands in the order of the day', () => {
    expect(BenchmarkSettingsSchema.safeParse(settings).success).toBe(true);
    const late = { ...settings, bandStarts: { night: 23, morning: 8, afternoon: 12, evening: 18 } };
    expect(BenchmarkSettingsSchema.safeParse(late).success).toBe(true);
  });

  it('refuses two bands at the same hour or out of order', () => {
    const same = { ...settings, bandStarts: { ...starts, evening: 13 } };
    expect(BenchmarkSettingsSchema.safeParse(same).success).toBe(false);
    const swapped = { ...settings, bandStarts: { ...starts, morning: 13, afternoon: 7 } };
    expect(BenchmarkSettingsSchema.safeParse(swapped).success).toBe(false);
  });

  it('refuses a share above a hundred and no top payer', () => {
    expect(BenchmarkSettingsSchema.safeParse({ ...settings, coverageMinPercent: 101 }).success).toBe(false);
    expect(BenchmarkSettingsSchema.safeParse({ ...settings, topPayers: 0 }).success).toBe(false);
  });
});
