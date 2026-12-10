import { describe, expect, it } from 'vitest';

import { departureApplier, departureRevealOpen, isLateDeparture } from '../departures';

const at = (iso: string) => new Date(iso);

describe('a departure at its hour (ADR 0166 § 2)', () => {
  it('is late only when still scheduled more than ten minutes after its hour', () => {
    const now = at('2026-11-21T18:00:00Z');
    const scheduled = { cancelledAt: null, appliedAt: null };
    expect(isLateDeparture({ ...scheduled, endsAt: at('2026-11-21T17:55:00Z') }, now)).toBe(false);
    expect(isLateDeparture({ ...scheduled, endsAt: at('2026-11-21T17:49:00Z') }, now)).toBe(true);
    expect(
      isLateDeparture({ endsAt: at('2026-11-21T17:00:00Z'), cancelledAt: null, appliedAt: now }, now),
    ).toBe(false);
    expect(
      isLateDeparture({ endsAt: at('2026-11-21T17:00:00Z'), cancelledAt: now, appliedAt: null }, now),
    ).toBe(false);
  });

  it('is applied by the owner who set it, or by an owner in office once he no longer is one', () => {
    expect(departureApplier('a', ['b', 'a'])).toBe('a');
    expect(departureApplier('a', ['b', 'c'])).toBe('b');
    expect(departureApplier('a', [])).toBe(null);
  });

  it('says an applied departure a day on whose Reveal access was neither ticked nor seen removed (§ 8)', () => {
    const appliedAt = at('2026-12-01T18:00:00Z');
    const day = at('2026-12-02T18:00:00Z');
    const applied = { appliedAt, cancelledAt: null, revealRemovedAt: null };
    const listed = { read: true, removed: false };
    const removed = { read: true, removed: true };
    const unread = { read: false, removed: false };
    expect(departureRevealOpen(applied, [listed], at('2026-12-02T17:59:00Z'))).toBe(null);
    expect(departureRevealOpen(applied, [listed], day)).toBe('listed');
    expect(departureRevealOpen(applied, [removed, listed], day)).toBe('listed');
    expect(departureRevealOpen(applied, [removed], day)).toBe(null);
    expect(departureRevealOpen(applied, [removed, unread], day)).toBe('unknown');
    expect(departureRevealOpen(applied, [unread], day)).toBe('unknown');
    expect(departureRevealOpen(applied, [], day)).toBe('unknown');
    expect(departureRevealOpen({ ...applied, revealRemovedAt: day }, [listed], day)).toBe(null);
    expect(departureRevealOpen({ ...applied, appliedAt: null }, [listed], day)).toBe(null);
    expect(
      departureRevealOpen({ appliedAt: null, cancelledAt: appliedAt, revealRemovedAt: null }, [listed], day),
    ).toBe(null);
  });
});
