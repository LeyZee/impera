import type { CreatorId, WeekBuyers, WeekBuyersScope } from '@impera/contracts';

import { shiftDay } from './agency-insights';
import { fansInEur, type FanEur, type SteeringCreatorRead, type SteeringRange } from './agency-steering';
import type { UsdRate } from './fan-ranking';

const TOP = 10;

/**
 * The steering's read on one week (ADR 0194 § 2, item 5): Monday to Sunday, and the week before as its previous
 * window, so the same reader serves the weekly review without a query of its own.
 */
export function weekRange(monday: string): SteeringRange {
  const sunday = shiftDay(monday, 6);
  const monthFrom = `${monday.slice(0, 7)}-01`;
  const next = new Date(Date.parse(`${monthFrom}T00:00:00Z`));
  next.setUTCMonth(next.getUTCMonth() + 1);
  return {
    today: sunday,
    from: monday,
    previousFrom: shiftDay(monday, -7),
    previousTo: shiftDay(monday, -1),
    profileFrom: shiftDay(sunday, -28),
    monthFrom,
    monthDays: Math.round((next.getTime() - Date.parse(`${monthFrom}T00:00:00Z`)) / 86_400_000),
  };
}

function scopeOf(fans: readonly FanEur[], range: SteeringRange, bounds: readonly number[]): WeekBuyersScope {
  const spends = fans
    .filter((fan) => fan.window > 0)
    .map((fan) => ({
      minor: Math.round(fan.window),
      first: fan.firstDay >= range.from && fan.firstDay <= range.today,
    }))
    .sort((a, b) => b.minor - a.minor);
  const bands = [...bounds, null].map((upToMinor) => ({ upToMinor, buyers: 0, revenueMinor: 0 }));
  for (const spend of spends) {
    const band =
      bands.find((one) => one.upToMinor === null || spend.minor <= one.upToMinor) ?? bands[bands.length - 1];
    if (band === undefined) continue;
    band.buyers += 1;
    band.revenueMinor += spend.minor;
  }
  return {
    buyers: spends.length,
    newBuyers: spends.filter((spend) => spend.first).length,
    revenueMinor: spends.reduce((sum, spend) => sum + spend.minor, 0),
    topTenMinor: spends.slice(0, TOP).reduce((sum, spend) => sum + spend.minor, 0),
    bands,
  };
}

/**
 * Who bought in the week, by basket band (`bounds`, the owner's setting, rising, in euro cents): a fan's total of the
 * week falls in the first band whose bound it does not pass, above the last bound in the last band. A fan is one fan
 * of one creator: the same person on two creators counts twice in the agency, as the register knows no person.
 * Pure.
 */
export function weekBuyers(
  creators: readonly SteeringCreatorRead[],
  range: SteeringRange,
  rate: UsdRate | null,
  bounds: readonly number[],
): WeekBuyers {
  const fans = fansInEur(creators, rate);
  const of = (creatorId: CreatorId) => fans.filter((fan) => fan.creatorId === creatorId);
  return {
    agency: scopeOf(fans, range, bounds),
    creators: creators.map((creator) => ({
      creatorId: creator.creatorId,
      buyers: scopeOf(of(creator.creatorId), range, bounds),
    })),
    dollarsUnconverted:
      rate === null &&
      creators.some((creator) => creator.fans.some((fan) => fan.currency === 'USD' && fan.windowMinor > 0)),
  };
}
