import { PayPeriodSchema, TeamMemberIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { weekCommissions, type WeekCommissionLine } from '../week-commissions';

/* Invented amounts (CLAUDE.md, rule 8 bis). The week of Monday 9 November 2026 in Paris, inside the period of the 1st. */
const THEO = TeamMemberIdSchema.parse('0192f3a0-0000-7000-8000-0000000000a1');
const INES = TeamMemberIdSchema.parse('0192f3a0-0000-7000-8000-0000000000a2');
const WEEK = {
  monday: '2026-11-09',
  from: new Date('2026-11-08T23:00:00.000Z'),
  to: new Date('2026-11-15T23:00:00.000Z'),
};
const FIRST = PayPeriodSchema.parse('2026-11-01');
const SECOND = PayPeriodSchema.parse('2026-11-16');

const line = (over: Partial<WeekCommissionLine>): WeekCommissionLine => ({
  memberId: THEO,
  period: FIRST,
  lastDay: '2026-11-15',
  status: 'draft',
  base: 'platform_net',
  netMinor: 10_000,
  commissionMinor: 1_000,
  sales: [],
  ...over,
});

describe('what the chatters cost over a week (ADR 0194 § 2, items 4 and 7)', () => {
  it('shares a statement out by the net of the week’s sales', () => {
    const cost = weekCommissions(
      [
        line({
          sales: [
            { netMinor: 300, occurredAt: new Date('2026-11-03T20:00:00.000Z') },
            { netMinor: 100, occurredAt: new Date('2026-11-10T20:00:00.000Z') },
          ],
        }),
      ],
      WEEK,
    );
    expect(cost).toEqual({
      members: [{ memberId: THEO, netEurMinor: 2_500, commissionMinor: 250 }],
      drafts: true,
      undatedSales: 0,
    });
  });

  it('shares a line of reports out by the week’s days in its period', () => {
    const cost = weekCommissions(
      [line({ base: 'gross_chain', status: 'validated', netMinor: 1_500, commissionMinor: 150 })],
      WEEK,
    );
    // Seven of the fifteen days of the period of the 1st.
    expect(cost).toEqual({
      members: [{ memberId: THEO, netEurMinor: 700, commissionMinor: 70 }],
      drafts: false,
      undatedSales: 0,
    });
  });

  it('leaves out a period the week does not touch, and counts the sales without an hour', () => {
    const cost = weekCommissions(
      [
        line({ memberId: INES, period: SECOND, lastDay: '2026-11-30', base: 'gross_chain' }),
        line({ sales: [{ netMinor: 500, occurredAt: null }] }),
      ],
      WEEK,
    );
    expect(cost).toEqual({ members: [], drafts: false, undatedSales: 1 });
  });
});
