import {
  DAY_PART_STARTS,
  DayPartSchema,
  FAN_PURCHASES_LISTED,
  type DayPart,
  type ExternalMedia,
  type FanSales,
  type SaleType,
} from '@impera/contracts';

/** A purchase of the platform's register, its refund taken off, in euro cents. */
export interface Purchase {
  readonly at: Date;
  readonly type: SaleType;
  readonly amountMinor: number;
  /** The hour it was made at on the creator's clock, 0 to 23. */
  readonly hour: number;
}

type MediaKind = ExternalMedia['kind'];

/** A paid media sent to him in a message Impera read, in euro cents. */
export interface Offer {
  readonly at: Date;
  readonly amountMinor: number;
  readonly isBought: boolean;
  readonly media: readonly MediaKind[];
}

/** The standard score of a one-sided 95 % confidence: a statistic, not a rule of the agency. */
const CONFIDENCE_Z = 1.645;

/**
 * Whether `times` out of `total` says « more often than not » beyond chance: the lower bound of the share (Wilson's
 * interval, right on a handful of purchases) stands above one half. Six out of seven does, two out of two does not.
 */
export function isHabit(times: number, total: number): boolean {
  if (total === 0) return false;
  const share = times / total;
  const z2 = CONFIDENCE_Z ** 2;
  const centre = share + z2 / (2 * total);
  const margin = CONFIDENCE_Z * Math.sqrt((share * (1 - share)) / total + z2 / (4 * total ** 2));
  return (centre - margin) / (1 + z2 / total) > 0.5;
}

/** The part of the day an hour falls in; the small hours are still the night before. */
export function dayPartOf(hour: number): DayPart {
  return DayPartSchema.options.findLast((part) => hour >= DAY_PART_STARTS[part]) ?? 'night';
}

/** The value found most often, and how many times. */
function mostFrequent<T>(values: readonly T[]): { readonly value: T; readonly times: number } | null {
  const times = new Map<T, number>();
  for (const value of values) times.set(value, (times.get(value) ?? 0) + 1);
  const [first] = [...times].toSorted(([, a], [, b]) => b - a);
  return first === undefined ? null : { value: first[0], times: first[1] };
}

/** The one kind a message sends; `null` when it mixes several, or says none (a media the key reads has no kind). */
function kindOf(media: readonly MediaKind[]): Exclude<MediaKind, 'unknown'> | null {
  const [first] = media;
  return first === undefined || first === 'unknown' || new Set(media).size > 1 ? null : first;
}

/** What his sheet says of his purchases: what they are, never what to offer him. */
export function fanSalesOf(purchases: readonly Purchase[], offers: readonly Offer[]): FanSales {
  const newest = purchases.toSorted((a, b) => b.at.getTime() - a.at.getTime());
  const amounts = newest.map((one) => one.amountMinor);
  const total = amounts.reduce((sum, amount) => sum + amount, 0);
  const byType = new Map<SaleType, { count: number; amountMinor: number }>();
  for (const { type, amountMinor } of newest) {
    const known = byType.get(type) ?? { count: 0, amountMinor: 0 };
    byType.set(type, { count: known.count + 1, amountMinor: known.amountMinor + amountMinor });
  }
  const bought = offers.filter((offer) => offer.isBought);
  const kinds = bought.map((offer) => kindOf(offer.media)).filter((kind) => kind !== null);
  const kind = mostFrequent(kinds);
  const part = mostFrequent(newest.map((one) => dayPartOf(one.hour)));
  const missed = offers
    .filter((offer) => !offer.isBought)
    .toSorted((a, b) => b.at.getTime() - a.at.getTime())[0];
  return {
    count: newest.length,
    prices:
      newest.length === 0
        ? null
        : {
            min: Math.min(...amounts),
            max: Math.max(...amounts),
            average: Math.round(total / newest.length),
          },
    byType: [...byType]
      .map(([type, sums]) => ({ type, ...sums }))
      .toSorted((a, b) => b.amountMinor - a.amountMinor),
    latest: newest
      .slice(0, FAN_PURCHASES_LISTED)
      .map(({ at, type, amountMinor }) => ({ at: at.toISOString(), type, amountMinor })),
    offers: { offered: offers.length, bought: bought.length },
    missed:
      missed === undefined
        ? null
        : { at: missed.at.toISOString(), amountMinor: missed.amountMinor, media: kindOf(missed.media) },
    prefers:
      kind !== null && isHabit(kind.times, kinds.length)
        ? { media: kind.value, bought: kind.times, of: kinds.length }
        : null,
    usualTime: part !== null && isHabit(part.times, newest.length) ? part.value : null,
  };
}
