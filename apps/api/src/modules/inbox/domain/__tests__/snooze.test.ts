import { describe, expect, it } from 'vitest';

import { SnoozeRefused } from '../errors';
import { checkSnooze } from '../snooze';

const NOW = new Date('2031-03-04T10:00:00.000Z');
const hours = (h: number) => new Date(NOW.getTime() + h * 3_600_000);

describe('« Plus tard » (ADR 0188 § 4)', () => {
  it('holds ahead and within three days', () => {
    expect(() => {
      checkSnooze(hours(1), NOW);
    }).not.toThrow();
    expect(() => {
      checkSnooze(hours(72), NOW);
    }).not.toThrow();
  });

  it('refuses now, the past and beyond three days', () => {
    for (const until of [NOW, hours(-1), hours(72.01)])
      expect(() => {
        checkSnooze(until, NOW);
      }).toThrow(SnoozeRefused);
  });
});
