import type { DeliveryLine } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { deliveryOutcome, onTimeShare, stillMissing } from '../delivery';

/* An invented week (ADR 0010): due Sunday 8 November 2026 at 23 h in Paris. */
const DUE = new Date('2026-11-08T22:00:00.000Z');
const MONDAY_AFTER = new Date('2026-11-09T07:00:00.000Z');
const SATURDAY = new Date('2026-11-07T10:00:00.000Z');

const line = (asked: number, received: number): DeliveryLine => ({ need: 'feed_shoot', asked, received });

describe('deliveryOutcome', () => {
  it('is on time when every line arrived by her deadline', () => {
    expect(deliveryOutcome([line(2, 2)], [line(2, 2)], DUE, MONDAY_AFTER)).toBe('on_time');
  });

  it('is on time as soon as it is complete, even before her deadline', () => {
    expect(deliveryOutcome([line(2, 2)], [line(2, 2)], DUE, SATURDAY)).toBe('on_time');
  });

  it('stays open before her deadline while something is short', () => {
    expect(deliveryOutcome([line(2, 1)], [line(2, 1)], DUE, SATURDAY)).toBe('open');
  });

  it('is late when it was completed after her deadline', () => {
    expect(deliveryOutcome([line(2, 1)], [line(2, 2)], DUE, MONDAY_AFTER)).toBe('late');
  });

  it('is missing when still short when read', () => {
    expect(deliveryOutcome([line(2, 0)], [line(2, 1)], DUE, MONDAY_AFTER)).toBe('missing');
  });
});

describe('stillMissing', () => {
  it('counts what is short, need by need, and leaves the lines received out', () => {
    expect(
      stillMissing([
        { need: 'feed_shoot', asked: 2, received: 2 },
        { need: 'reveal_story', asked: 7, received: 4 },
        { need: 'script', asked: 1, received: 0 },
      ]),
    ).toEqual({ reveal_story: 3, script: 1 });
  });
});

describe('onTimeShare', () => {
  it('counts the weeks on time against those that asked her something and are over', () => {
    expect(onTimeShare(['on_time', 'late', null, 'missing', 'on_time', 'open'])).toEqual({
      onTime: 2,
      counted: 4,
    });
  });

  it('counts nothing when no week asked her anything', () => {
    expect(onTimeShare([null, null])).toEqual({ onTime: 0, counted: 0 });
  });
});
