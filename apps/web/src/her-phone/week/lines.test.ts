import { CustomOrderIdSchema, type CreatorCustomOrder } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { orderOf } from './lines';

const order = (id: number, fanName: string, startsAt: string | null): CreatorCustomOrder => ({
  id: CustomOrderIdSchema.parse(`0192f3a0-0000-7000-8000-00000000000${String(id)}`),
  fanName,
  step: 'todo',
  state: 'deposit_paid',
  format: 'call',
  minutes: 10,
  details: {},
  suggestedMinor: null,
  priceMinor: null,
  depositMinor: null,
  fanSpentMinor: 0,
  answerBy: null,
  cam: startsAt === null ? null : { startsAt, endsAt: startsAt },
  deliverBy: null,
  lateTold: false,
  drop: null,
  redo: null,
  payBy: null,
  shareBps: null,
  ticket: null,
  createdAt: '2030-03-01T10:00:00.000Z',
  updatedAt: '2030-03-01T10:00:00.000Z',
});

describe('the order a booked cam opens (recette 25/12)', () => {
  const cam = { start: 21 * 60 + 15, end: 21 * 60 + 25, fanName: 'Hugo' };
  const orders = [
    order(1, 'Hugo', null),
    order(2, 'Nathan', '2030-03-04T20:15:00.000Z'),
    order(3, 'Hugo', '2030-03-05T20:15:00.000Z'),
    order(4, 'Hugo', '2030-03-04T20:15:00.000Z'),
  ];

  it('is that fan’s, that day, at that hour', () => {
    expect(orderOf(orders, cam, '2030-03-04', 'Europe/Paris')).toEqual({ commande: orders[3]?.id });
  });

  it('is the whole list when none is found', () => {
    expect(orderOf(orders, cam, '2030-03-06', 'Europe/Paris')).toEqual({});
  });
});
