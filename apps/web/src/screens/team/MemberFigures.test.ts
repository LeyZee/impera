import {
  ShiftReportSchema,
  ShiftSchema,
  type Shift,
  type ShiftReport,
  type ShiftReportList,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { memberWork } from './MemberFigures';

/* Invented shifts and amounts: no real data (ADR 0010). */
const NOW = new Date('2026-10-20T12:00:00.000Z');
const uid = (n: number): string => `0199f2a0-0000-7000-8000-0000000000${String(n)}`;
const THEO = uid(11);
const OTHER = uid(12);

/** A shift of a day of October, over at 18 h UTC. */
const shift = (n: number, day: string, memberId = THEO): Shift =>
  ShiftSchema.parse({
    id: uid(n),
    creatorId: uid(80),
    platformAccountId: uid(81),
    memberId,
    startsAt: `2026-10-${day}T10:00:00.000Z`,
    endsAt: `2026-10-${day}T18:00:00.000Z`,
    templateId: null,
    stoppedAt: null,
    checkedInAt: null,
  });
/** The report of the shift `n`, or a correction of it. */
const report = (
  n: number,
  amountMinor: number,
  patch: { readonly status?: 'rejected'; readonly correctsId?: string } = {},
): ShiftReport =>
  ShiftReportSchema.parse({
    id: uid(n + (patch.correctsId === undefined ? 30 : 60)),
    shiftId: uid(n),
    creatorId: uid(80),
    platformAccountId: uid(81),
    memberId: THEO,
    period: '2026-10-16',
    correctsId: null,
    amount: { amountMinor, currency: 'EUR' },
    comment: null,
    incident: null,
    status: 'validated',
    version: 1,
    byAgency: false,
    canReview: true,
    submittedAt: '2026-10-19T19:00:00Z',
    reviewedAt: '2026-10-19T20:00:00Z',
    reviewNote: null,
    reviewKind: 'human',
    explanation: null,
    check: null,
    earningsSource: 'declared',
    createdAt: '2026-10-19T19:00:00Z',
    ...patch,
  });
const list = (shifts: Shift[], reports: ShiftReport[]): ShiftReportList => ({
  shifts,
  reports,
  accounts: [],
  members: [],
});

describe('memberWork', () => {
  it('counts the reports of his shifts over in this fortnight, never a colleague’s nor one still running', () => {
    const work = memberWork(
      list(
        [shift(20, '14'), shift(21, '17'), shift(22, '18'), shift(23, '20'), shift(24, '18', OTHER)],
        [report(20, 1_000), report(21, 2_000), report(24, 9_000)],
      ),
      THEO,
      NOW,
      'Europe/Paris',
    );
    expect(work).toMatchObject({ reported: 1, over: 2 });
  });

  it('adds what he declared day by day over two weeks, its corrections with it, a report sent back aside', () => {
    const work = memberWork(
      list(
        [shift(21, '19'), shift(22, '18'), shift(23, '02')],
        [
          report(21, 5_000),
          report(21, -1_000, { correctsId: uid(51) }),
          report(22, 3_000, { status: 'rejected' }),
          report(23, 7_000),
        ],
      ),
      THEO,
      NOW,
      'Europe/Paris',
    );
    expect(work.days).toHaveLength(14);
    expect(work.days.filter((day) => day.minor > 0)).toEqual([{ day: '2026-10-19', minor: 4_000 }]);
    expect(work.days.at(-1)?.day).toBe('2026-10-20');
  });
});
