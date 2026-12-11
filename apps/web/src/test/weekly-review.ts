import {
  CreatorSummarySchema,
  OwnerWeeklyReviewSchema,
  TeamMemberSchema,
  type CreatorSummary,
  type OwnerWeeklyReview,
  type TeamMember,
} from '@impera/contracts';

/** « Ta semaine » for the tests and the captures: invented creators, members and amounts (CLAUDE.md § 8 bis). */

export const LINA = '0199f2a0-0000-7000-8000-00000000c001';
export const NORA = '0199f2a0-0000-7000-8000-00000000c002';
export const THEO = '0199f2a0-0000-7000-8000-00000000d001';
export const INES = '0199f2a0-0000-7000-8000-00000000d002';

const figures = (revenueMinor: number) => ({
  revenueMinor,
  revenueExclVatMinor: Math.round(revenueMinor / 1.2),
  netMinor: Math.round(revenueMinor * 0.66),
  agencyMinor: Math.round(revenueMinor * 0.31),
  creatorMinor: Math.round(revenueMinor * 0.35),
  agencyTransferVatMinor: Math.round(revenueMinor * 0.06),
  sales: Math.round(revenueMinor / 1_730),
  refunds: 0,
});

const subscriberFigures = (newSubscribers: number, unsubscribes: number) => ({
  activeAtEnd: 431,
  activeBefore: 431 - newSubscribers + unsubscribes,
  newSubscribers,
  unsubscribes,
  renewals: 37,
  ppvSent: 213,
  ppvPurchased: 41,
  messagesSent: 1_890,
  messagesReceived: 2_310,
  daysRead: 7,
  days: 7,
});

/** The week of `monday`, its two creators selling `lina` and `nora` (in cents), against `objective`. */
export function demoWeek(
  monday: string,
  lina = 481_300,
  nora = 136_700,
  objective: number | null = 703_000,
): OwnerWeeklyReview {
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.parse(`${monday}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10);
    return { day, revenueMinor: 0, agencyMinor: 0, creatorMinor: 0, byCreator: [], byKind: [] };
  });
  return OwnerWeeklyReviewSchema.parse({
    week: monday,
    computedAt: '2026-12-14T08:40:00.000Z',
    objective: { state: 'read', data: { objectiveMinor: objective } },
    sales: {
      state: 'read',
      data: {
        totals: { current: figures(lina + nora), previous: figures(577_900) },
        byCreator: [
          { ...figures(lina), creatorId: LINA, previousRevenueMinor: 429_700 },
          { ...figures(nora), creatorId: NORA, previousRevenueMinor: 148_200 },
        ],
        days,
        previousDays: days.map((one) => ({ day: one.day, revenueMinor: 0 })),
        fans: {
          paying: 58,
          previousPaying: 51,
          newPaying: 23,
          topTenShare: 46,
          averagePerPayingMinor: 10_650,
        },
        subscribers: {
          current: subscriberFigures(142, 61),
          previous: subscriberFigures(124, 55),
          days: days.map((one) => ({ day: one.day, active: 431 })),
          readAt: '2026-12-14T06:00:00.000Z',
        },
        dollarsLeftOut: false,
      },
    },
    margin: {
      state: 'read',
      data: {
        agencyMinor: 289_700,
        chattersMinor: 61_300,
        aiMinor: 14_900,
        marginMinor: 213_500,
        estimated: true,
      },
    },
    buyers: {
      state: 'read',
      data: {
        agency: {
          buyers: 58,
          newBuyers: 23,
          revenueMinor: 617_000,
          topTenMinor: 283_800,
          bands: [
            { upToMinor: 2_900, buyers: 31, revenueMinor: 51_700 },
            { upToMinor: 4_900, buyers: 18, revenueMinor: 71_300 },
            { upToMinor: null, buyers: 9, revenueMinor: 494_000 },
          ],
        },
        creators: [],
        dollarsUnconverted: false,
      },
    },
    lyah: {
      state: 'read',
      data: {
        from: '2026-12-06T23:00:00.000Z',
        to: '2026-12-13T23:00:00.000Z',
        creators: [
          {
            creatorId: LINA,
            ai: { conversations: 212, sales: 61, salesEurMinor: 114_700 },
            human: { conversations: 141, sales: 83, salesEurMinor: 100_100 },
            aiCostEurMinor: 11_300,
          },
          {
            creatorId: NORA,
            ai: { conversations: 96, sales: 19, salesEurMinor: 51_900 },
            human: { conversations: 57, sales: 31, salesEurMinor: 40_700 },
            aiCostEurMinor: 3_600,
          },
        ],
        dollarsUnconverted: false,
      },
    },
    chatters: {
      state: 'read',
      data: [
        {
          memberId: THEO,
          shifts: 5,
          minutes: 2_390,
          late: 2,
          lateMinutes: 23,
          missed: 1,
          netEurMinor: 107_300,
          commissionMinor: 35_900,
        },
        {
          memberId: INES,
          shifts: 4,
          minutes: 1_910,
          late: 0,
          lateMinutes: 0,
          missed: 0,
          netEurMinor: 108_100,
          commissionMinor: 25_400,
        },
      ],
    },
    deliveries: {
      state: 'read',
      data: [
        {
          creatorId: LINA,
          weeks: ['2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07'].map((week) => ({
            week,
            outcome: 'on_time',
            missing: {},
          })),
        },
        {
          creatorId: NORA,
          weeks: [
            { week: '2026-11-16', outcome: 'on_time', missing: {} },
            { week: '2026-11-23', outcome: 'late', missing: {} },
            { week: '2026-11-30', outcome: 'missing', missing: {} },
            { week: '2026-12-07', outcome: 'late', missing: {} },
          ],
        },
      ],
    },
    ahead: {
      toFill: {
        state: 'read',
        data: { creators: [{ creatorId: NORA, slots: 1, places: 2, openMinutes: 360 }] },
      },
      stock: { state: 'not_read' },
      scriptsExhausted: { state: 'read', data: { creators: [{ creatorId: LINA, conversations: 3 }] } },
    },
    unmeasured: ['actions', 'burned_fans', 'red_lines', 'missed_revenue', 'lyah_cuts', 'week_dates'],
  });
}

/** The same week with every part the server could not read. */
export function partialWeek(monday: string): OwnerWeeklyReview {
  const full = demoWeek(monday);
  return {
    ...full,
    margin: { state: 'not_read' },
    buyers: { state: 'not_read' },
    lyah: { state: 'not_read' },
    chatters: { state: 'not_read' },
  };
}

export const DEMO_CREATORS: CreatorSummary[] = [
  CreatorSummarySchema.parse({ id: LINA, displayName: 'Lina', timezone: 'Europe/Paris' }),
  CreatorSummarySchema.parse({ id: NORA, displayName: 'Nora', timezone: 'Europe/Paris' }),
];

const member = (id: string, n: number, displayName: string): TeamMember =>
  TeamMemberSchema.parse({
    id,
    userId: `0199f2a0-0000-7000-8000-00000000e00${String(n)}`,
    email: `membre${String(n)}@example.test`,
    firstName: displayName,
    lastName: 'Exemple',
    displayName,
    teamRole: 'chatter',
    status: 'active',
    country: 'FR',
    timeZone: 'Europe/Paris',
    color: null,
    joinedOn: '2026-09-01',
    creatorIds: [LINA],
    commission: null,
    invitationPending: false,
    invitationExpiresAt: null,
  });

export const DEMO_MEMBERS: TeamMember[] = [member(THEO, 1, 'Théo'), member(INES, 2, 'Inès')];
