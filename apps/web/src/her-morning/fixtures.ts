import type { CreatorMorning } from '@impera/contracts';

const DAYS = [2300, 3300, 3900, 2400, 1800, 2900, 2200];

/** An invented day, tuesday 22 December: read to its end, above an ordinary tuesday. */
export const morningOf = (over: Partial<CreatorMorning> = {}): CreatorMorning => {
  const creatorMinor = over.creatorMinor ?? 3300;
  return {
    day: '2026-12-22',
    complete: true,
    lastReadAt: '2026-12-23T06:00:00.000Z',
    currency: 'EUR',
    creatorMinor,
    sold: [
      { saleType: 'ppv', count: 1 },
      { saleType: 'mass_dm', count: 1 },
      { saleType: 'tip', count: 1 },
    ],
    days: [...DAYS, creatorMinor].map((minor, index) => ({
      day: `2026-12-${String(15 + index)}`,
      creatorMinor: minor,
    })),
    usualMinor: 1690,
    bestOfMonth: false,
    passedLastMonth: false,
    sinceMidnightMinor: 0,
    ...over,
  };
};
