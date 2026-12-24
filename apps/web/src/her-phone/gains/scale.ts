import type { CreatorEarnings, Currency } from '@impera/contracts';

import { addDays } from '@/scheduling/time';
import { daysOf } from '@/screens/sales/earnings-view';

/*
 * The bars of Gains on her phone (maquette validée par Charles le 24/12): her part, one bar a day. A day alone stands
 * among the week around it. Pure.
 */

export interface Bar {
  readonly day: string;
  readonly minor: number;
  readonly currency: Currency;
}

/** The days shown around one day: a week and the day itself. */
const AROUND = 8;

/** The last of the days drawn around `day`: today while it is near, else the day itself. */
export const endAround = (day: string, today: string): string =>
  day > addDays(today, -AROUND) ? today : day;

/** The bars of a day alone: the week that ends at `end`, read from the months it crosses. */
export function barsAround(months: readonly CreatorEarnings[], end: string): readonly Bar[] {
  const all = months.flatMap((month) => daysOf(month, end));
  return Array.from({ length: AROUND }, (_, index) => addDays(end, index - AROUND + 1)).map(
    (day) => all.find((one) => one.day === day) ?? { day, minor: 0, currency: all[0]?.currency ?? 'EUR' },
  );
}

/** Which bar the finger is on, from where it stands across them. */
export function barAt(share: number, count: number): number {
  if (!Number.isFinite(share)) return 0;
  return Math.max(0, Math.min(count - 1, Math.floor(share * count)));
}
