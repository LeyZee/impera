import { describe, expect, it } from 'vitest';

import { unansweredOrders } from '../unanswered';

const NOW = new Date('2026-12-18T20:00:00Z');
const at = (iso: string) => new Date(iso);

describe('the agency’s net on a fan’s order (audit du 06/12, point 1)', () => {
  it('tells an order whose « Temps pour répondre » has passed, not one still in time', () => {
    const orders = [
      { id: 'late', creatorId: 'nora', updatedAt: at('2026-12-18T16:00:00Z') },
      { id: 'just', creatorId: 'nora', updatedAt: at('2026-12-18T17:00:00Z') },
      { id: 'early', creatorId: 'nora', updatedAt: at('2026-12-18T17:30:00Z') },
    ];
    // An invented delay (ADR 0010): three hours.
    expect(unansweredOrders(orders, new Map([['nora', 3]]), NOW).map((order) => order.id)).toEqual([
      'late',
      'just',
    ]);
  });

  it('is never late while her delay is not typed', () => {
    const orders = [{ id: 'old', creatorId: 'zoe', updatedAt: at('2026-11-01T00:00:00Z') }];
    expect(unansweredOrders(orders, new Map([['zoe', null]]), NOW)).toEqual([]);
    expect(unansweredOrders(orders, new Map(), NOW)).toEqual([]);
  });

  it('tells a cam of tonight at once, delay typed or not (ADR 0208)', () => {
    const orders = [{ id: 'tonight', creatorId: 'zoe', updatedAt: NOW, urgent: true }];
    expect(unansweredOrders(orders, new Map([['zoe', null]]), NOW)).toHaveLength(1);
  });
});
