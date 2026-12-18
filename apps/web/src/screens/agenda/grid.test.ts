import { describe, expect, it } from 'vitest';

import { monthDays, monthLabel, monthOf, monthRange } from './grid';

/* Her Mois, pure (CR-05 b2), invented (ADR 0010): Paris, November 2026. */

describe('the month', () => {
  it('shows whole weeks, Monday to Sunday, within the 42 days the server answers', () => {
    const days = monthDays('2026-11-18');
    expect(days[0]).toBe('2026-10-26');
    expect(days.at(-1)).toBe('2026-12-06');
    expect(days).toHaveLength(42);
    expect(monthDays('2027-02-10')).toHaveLength(28);
    expect(monthRange('2026-11-18')).toEqual({ from: '2026-10-26', to: '2026-12-06' });
  });

  it('moves month by month and names it', () => {
    expect(monthOf('2026-11-18', 1)).toBe('2026-12-01');
    expect(monthOf('2026-01-31', -1)).toBe('2025-12-01');
    expect(monthLabel('2026-11-18')).toBe('Novembre 2026');
  });
});
