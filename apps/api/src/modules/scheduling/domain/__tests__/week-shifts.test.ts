import { describe, expect, it } from 'vitest';

import { weekShifts } from '../week-shifts';

/* An invented week (ADR 0010): Monday 9 November 2026 in Paris, read on Wednesday the 11th at noon. */
const RANGE = { from: new Date('2026-11-08T23:00:00.000Z'), to: new Date('2026-11-15T23:00:00.000Z') };
const NOW = new Date('2026-11-11T11:00:00.000Z');
const THEO = '0192f3a0-0000-7000-8000-0000000000a1';

const shift = (start: string, end: string, checkedIn: string | null, stopped: string | null = null) => ({
  memberId: THEO,
  startsAt: new Date(start),
  endsAt: new Date(end),
  stoppedAt: stopped === null ? null : new Date(stopped),
  checkedInAt: checkedIn === null ? null : new Date(checkedIn),
});

describe('each chatter’s shifts of the week (ADR 0194 § 2, item 7)', () => {
  it('counts the minutes, the late and the missed shifts over at the time read', () => {
    expect(
      weekShifts(
        [
          // On time, taken within its first minute.
          shift('2026-11-09T08:00:00Z', '2026-11-09T12:00:00Z', '2026-11-09T08:00:40Z'),
          // Twelve minutes late.
          shift('2026-11-10T08:00:00Z', '2026-11-10T10:00:00Z', '2026-11-10T08:12:30Z'),
          // Never taken.
          shift('2026-11-10T18:00:00Z', '2026-11-10T19:30:00Z', null),
          // Under way at the time read: nothing yet.
          shift('2026-11-11T10:00:00Z', '2026-11-11T14:00:00Z', '2026-11-11T10:00:00Z'),
          // The Sunday before: another week.
          shift('2026-11-08T18:00:00Z', '2026-11-08T20:00:00Z', null),
        ],
        RANGE,
        NOW,
      ),
    ).toEqual({
      members: [{ memberId: THEO, shifts: 3, minutes: 450, late: 1, lateMinutes: 12, missed: 1 }],
    });
  });

  it('counts nothing for a week with no shift over', () => {
    expect(weekShifts([], RANGE, NOW)).toEqual({ members: [] });
  });
});
