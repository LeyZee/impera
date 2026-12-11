import { CreatorIdSchema, newId, WeekBuyersSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { SteeringCreatorRead, SteeringFanRead } from '../agency-steering';
import type { UsdRate } from '../fan-ranking';
import { weekBuyers, weekRange } from '../week-buyers';

// Everything below is invented (ADR 0010), bounds included: the real ones are the owner's setting.
const LINA = newId(CreatorIdSchema);
const MAYA = newId(CreatorIdSchema);
const MONDAY = '2026-11-09';
const range = weekRange(MONDAY);
const RATE: UsdRate = { day: MONDAY, rateMicros: 900_000 };
const BOUNDS = [1_000, 5_000];

const creator = (creatorId: typeof LINA, fans: SteeringFanRead[]): SteeringCreatorRead => ({
  creatorId,
  name: 'Inventée',
  registerSince: '2026-10-01',
  objectiveMinor: null,
  days: [],
  hours: [],
  fans,
  wrote: null,
  stats: [],
});

let keys = 0;
const fan = (windowMinor: number, over: Partial<SteeringFanRead> = {}): SteeringFanRead => ({
  key: `a:${String(++keys)}`,
  fanName: null,
  conversationId: null,
  currency: 'EUR',
  firstDay: '2026-10-01',
  lastDay: '2026-11-12',
  lifetimeMinor: windowMinor,
  windowMinor,
  windowPurchases: windowMinor > 0 ? 1 : 0,
  previousPurchases: 0,
  withheld: false,
  ...over,
});

describe('weekRange', () => {
  it('reads Monday to Sunday, and the week before as its previous window', () => {
    expect(range).toMatchObject({
      from: MONDAY,
      today: '2026-11-15',
      previousFrom: '2026-11-02',
      previousTo: '2026-11-08',
      monthFrom: '2026-11-01',
      monthDays: 30,
    });
  });
});

describe('weekBuyers (ADR 0194 § 2, item 5)', () => {
  it('puts each buyer of the week in the first band his total does not pass, the last one above every bound', () => {
    const buyers = weekBuyers(
      [
        creator(LINA, [fan(800), fan(1_000), fan(3_000, { firstDay: '2026-11-10' }), fan(0)]),
        creator(MAYA, [fan(9_000)]),
      ],
      range,
      RATE,
      BOUNDS,
    );
    expect(WeekBuyersSchema.parse(buyers)).toEqual(buyers);
    expect(buyers.agency).toEqual({
      buyers: 4,
      newBuyers: 1,
      revenueMinor: 13_800,
      topTenMinor: 13_800,
      bands: [
        { upToMinor: 1_000, buyers: 2, revenueMinor: 1_800 },
        { upToMinor: 5_000, buyers: 1, revenueMinor: 3_000 },
        { upToMinor: null, buyers: 1, revenueMinor: 9_000 },
      ],
    });
    expect(buyers.creators.map((one) => [one.creatorId, one.buyers.buyers])).toEqual([
      [LINA, 3],
      [MAYA, 1],
    ]);
  });

  it('weighs the ten first fans against all, and brings dollars to euros', () => {
    const many = Array.from({ length: 12 }, (_, index) => fan(1_000 + index * 100));
    const dollars = fan(1_000, { currency: 'USD' });
    const buyers = weekBuyers([creator(LINA, [...many, dollars])], range, RATE, []);
    expect(buyers.agency.buyers).toBe(13);
    expect(buyers.agency.bands).toEqual([{ upToMinor: null, buyers: 13, revenueMinor: 18_600 + 900 }]);
    // The two smallest out of the top ten: 1 000 and 1 100, then the 900 of the dollars.
    expect(buyers.agency.topTenMinor).toBe(18_600 + 900 - 1_000 - 1_100 - 900);
    expect(buyers.dollarsUnconverted).toBe(false);
  });

  it('leaves dollars out without a rate, and says so', () => {
    const buyers = weekBuyers(
      [creator(LINA, [fan(2_000), fan(3_000, { currency: 'USD' })])],
      range,
      null,
      BOUNDS,
    );
    expect(buyers.agency.buyers).toBe(1);
    expect(buyers.dollarsUnconverted).toBe(true);
  });
});
