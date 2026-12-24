import { describe, expect, it } from 'vitest';

import { deliverByOf, isOverdue, type MadeOrder } from '../delivery';

/* Invented days and hours, never the agency's (règle 8 bis). */
const paid = new Date('2030-03-01T10:00:00.000Z');
const video: MadeOrder = {
  state: 'deposit_paid',
  format: 'video',
  depositMinor: 1000,
  decidedAt: new Date('2030-02-28T10:00:00.000Z'),
  updatedAt: paid,
};

describe('a made order to deliver (maquette « Commandes de fans » v4, § 3)', () => {
  it('is due her delay after its payment', () => {
    expect(deliverByOf(video, 3)?.toISOString()).toBe('2030-03-04T10:00:00.000Z');
  });

  it('counts from her yes when nothing is paid first', () => {
    const atDelivery: MadeOrder = { ...video, state: 'creator_yes', depositMinor: null };
    expect(deliverByOf(atDelivery, 2)?.toISOString()).toBe('2030-03-02T10:00:00.000Z');
  });

  it('is never due without a delay, for a cam, before payment or once closed', () => {
    expect(deliverByOf(video, null)).toBeNull();
    expect(deliverByOf({ ...video, format: 'video_call_talk' }, 3)).toBeNull();
    expect(deliverByOf({ ...video, state: 'creator_yes' }, 3)).toBeNull();
    expect(deliverByOf({ ...video, state: 'delivered' }, 3)).toBeNull();
  });

  it('is late once its time is past', () => {
    expect(isOverdue(video, 3, new Date('2030-03-04T09:59:00.000Z'))).toBe(false);
    expect(isOverdue(video, 3, new Date('2030-03-04T10:00:00.000Z'))).toBe(true);
    expect(isOverdue(video, null, new Date('2031-01-01T00:00:00.000Z'))).toBe(false);
  });
});
