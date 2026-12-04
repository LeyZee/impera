import { describe, expect, it } from 'vitest';

import { seniorityReading } from '../seniority';

/** « Fan repris » (03/12/2026): invented dates only. */
const firstReadAt = new Date('2026-11-01T12:00:00Z');
const before = new Date('2026-05-10T08:00:00Z');
const after = new Date('2026-11-02T09:00:00Z');

describe('seniorityReading', () => {
  it('takes his first subscription as his seniority, else his conversation’s start', () => {
    expect(seniorityReading({ startedAt: after, subscribedAt: before, firstReadAt }).platformSince).toEqual(
      before,
    );
    expect(seniorityReading({ startedAt: before, subscribedAt: null, firstReadAt }).platformSince).toEqual(
      before,
    );
    expect(seniorityReading({ startedAt: null, subscribedAt: null, firstReadAt }).platformSince).toBeNull();
  });

  it('says resumed a conversation that started before Impera first read her account', () => {
    expect(seniorityReading({ startedAt: before, subscribedAt: before, firstReadAt }).resumed).toBe(true);
    expect(seniorityReading({ startedAt: before, subscribedAt: null, firstReadAt }).resumed).toBe(true);
  });

  it('never says resumed a conversation that started after it, whatever his subscription', () => {
    // An old subscriber who writes for the first time after Impera came: nobody talked to him before.
    expect(seniorityReading({ startedAt: after, subscribedAt: before, firstReadAt }).resumed).toBe(false);
    expect(seniorityReading({ startedAt: after, subscribedAt: null, firstReadAt }).resumed).toBe(false);
    expect(seniorityReading({ startedAt: firstReadAt, subscribedAt: null, firstReadAt }).resumed).toBe(false);
  });

  it('reads his subscription when the platform does not date the conversation, and nothing from nothing', () => {
    expect(seniorityReading({ startedAt: null, subscribedAt: before, firstReadAt }).resumed).toBe(true);
    expect(seniorityReading({ startedAt: null, subscribedAt: after, firstReadAt }).resumed).toBe(false);
    expect(seniorityReading({ startedAt: null, subscribedAt: null, firstReadAt }).resumed).toBe(false);
  });
});
