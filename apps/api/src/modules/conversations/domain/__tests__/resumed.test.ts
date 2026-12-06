import { describe, expect, it } from 'vitest';

import { resumedOf, type ResumedSignals } from '../resumed';

/** « Fan repris » (03/12/2026): invented dates only. */
const firstPollAt = new Date('2026-11-30T09:00:00Z');
const since = new Date('2026-04-02T10:00:00Z');
const none: ResumedSignals = {
  read: null,
  platformSince: null,
  firstMessageAt: new Date('2026-12-01T10:00:00Z'),
  firstPollAt,
  boughtBefore: false,
};

describe('resumedOf', () => {
  it('follows the poll’s reading of the platform once it was made, either way', () => {
    expect(resumedOf({ ...none, read: true, platformSince: since })).toEqual({ platformSince: since });
    expect(resumedOf({ ...none, read: true })).toEqual({ platformSince: null });
    expect(
      resumedOf({
        ...none,
        read: false,
        firstMessageAt: new Date('2026-11-29T09:00:00Z'),
        boughtBefore: true,
      }),
    ).toBeUndefined();
  });

  it('until then, says resumed a fan whose messages were there before her account’s first read', () => {
    expect(resumedOf({ ...none, firstMessageAt: new Date('2026-11-29T20:00:00Z') })).toEqual({
      platformSince: null,
    });
  });

  it('until then, says resumed a fan who bought a pay-per-view before his first message Impera holds', () => {
    expect(resumedOf({ ...none, boughtBefore: true })).toEqual({ platformSince: null });
  });

  it('never says resumed a fan who came after her account’s first read, with nothing bought before', () => {
    expect(resumedOf(none)).toBeUndefined();
    expect(resumedOf({ ...none, firstMessageAt: firstPollAt })).toBeUndefined();
    expect(resumedOf({ ...none, firstMessageAt: null })).toBeUndefined();
    expect(resumedOf({ ...none, firstPollAt: null })).toBeUndefined();
  });
});
