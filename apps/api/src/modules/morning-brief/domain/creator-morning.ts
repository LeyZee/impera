import {
  CREATOR_MORNING_DAYS_BEFORE,
  shortAmount,
  type CreatorMorning,
  type CreatorSalesRow,
  type Currency,
  type PushMessage,
  type SaleType,
} from '@impera/contracts';

import { USUAL_WEEKS } from './brief';
import { hourAt, monthEnd, shiftDay } from './clock';

/** Fewer same days of the week than this say nothing of an ordinary one. */
const USUAL_MIN_WEEKS = 2;

/** A « best day of the month » is said once a week of it was read: on the 2nd it would mean nothing. */
const BEST_AFTER_DAYS = 7;

export interface CreatorMorningFacts {
  /** Today, in the sales' time zone. */
  readonly today: string;
  /** Every register was read since midnight. */
  readonly complete: boolean;
  readonly lastReadAt: string | null;
  /** The day of her oldest sale; null without one. */
  readonly since: string | null;
  /** From {@link morningRange}, today included. */
  readonly rows: readonly Pick<CreatorSalesRow, 'day' | 'currency' | 'saleType' | 'sales' | 'creatorMinor'>[];
}

const monthStart = (day: string): string => `${day.slice(0, 7)}-01`;

/** The days a morning reads: the whole month before yesterday's, and the weeks its average looks at, to today. */
export function morningRange(today: string): { readonly from: string; readonly to: string } {
  const yesterday = shiftDay(today, -1);
  const lastMonth = monthStart(shiftDay(monthStart(yesterday), -1));
  const usual = shiftDay(yesterday, -7 * USUAL_WEEKS);
  return { from: lastMonth < usual ? lastMonth : usual, to: today };
}

/** The currency she sold the most in over the days shown: amounts of two are never added up. */
function mainCurrency(rows: CreatorMorningFacts['rows']): Currency {
  const sums = new Map<Currency, number>();
  for (const row of rows) sums.set(row.currency, (sums.get(row.currency) ?? 0) + row.creatorMinor);
  return [...sums].toSorted(([, a], [, b]) => b - a)[0]?.[0] ?? 'EUR';
}

/**
 * Her morning on the day before `today`; null before her register begins. While yesterday is not read to its end nothing
 * is compared: it would judge a figure that still grows.
 */
export function creatorMorning(facts: CreatorMorningFacts): CreatorMorning | null {
  const { today, complete, since } = facts;
  const day = shiftDay(today, -1);
  if (since === null || since > day) return null;
  const currency = mainCurrency(facts.rows);
  const rows = facts.rows.filter((row) => row.currency === currency);
  const byDay = new Map<string, number>();
  for (const row of rows) byDay.set(row.day, (byDay.get(row.day) ?? 0) + row.creatorMinor);
  const on = (one: string): number => byDay.get(one) ?? 0;
  const between = (from: string, to: string): number =>
    [...byDay].reduce((sum, [one, minor]) => (one >= from && one <= to ? sum + minor : sum), 0);

  const sold = new Map<SaleType, number>();
  // Counts, whatever the currency: a sale in another one happened all the same.
  for (const row of facts.rows)
    if (row.day === day && row.sales > 0) sold.set(row.saleType, (sold.get(row.saleType) ?? 0) + row.sales);

  const hers = on(day);
  const start = monthStart(day);
  const same = Array.from({ length: USUAL_WEEKS }, (_, i) => shiftDay(day, -7 * (i + 1))).filter(
    (one) => one >= since,
  );
  const readFrom = since > start ? since : start;
  const bestBefore = Math.max(
    0,
    ...[...byDay].filter(([one]) => one >= start && one < day).map(([, m]) => m),
  );
  const lastMonth = monthStart(shiftDay(start, -1));
  const before = between(lastMonth, monthEnd(lastMonth));
  return {
    day,
    complete,
    lastReadAt: facts.lastReadAt,
    currency,
    creatorMinor: hers,
    sold: [...sold]
      .map(([saleType, count]) => ({ saleType, count }))
      .toSorted((a, b) => b.count - a.count || a.saleType.localeCompare(b.saleType)),
    days: Array.from({ length: CREATOR_MORNING_DAYS_BEFORE + 1 }, (_, i) => {
      const one = shiftDay(day, i - CREATOR_MORNING_DAYS_BEFORE);
      return { day: one, creatorMinor: on(one) };
    }),
    usualMinor:
      complete && same.length >= USUAL_MIN_WEEKS
        ? Math.round(same.reduce((sum, one) => sum + on(one), 0) / same.length)
        : null,
    bestOfMonth: complete && hers > 0 && hers > bestBefore && shiftDay(readFrom, BEST_AFTER_DAYS) <= day,
    passedLastMonth:
      complete &&
      since <= lastMonth &&
      before > 0 &&
      between(start, shiftDay(day, -1)) <= before &&
      between(start, day) > before,
    sinceMidnightMinor: Math.max(0, on(today)),
  };
}

const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' });
const monthName = (day: string): string => MONTH.format(new Date(`${day}T12:00:00Z`));
const deMonth = (name: string): string => (/^[aeiouyéèh]/iu.test(name) ? `d’${name}` : `de ${name}`);

const HER_PAGE = '/';
const TAG = 'creator-morning';
const STORY = 'Aujourd’hui, pense à ta story.';

/** What a locked screen says of any morning once she asked for discretion: no amount, no word of the trade. */
export const DISCREET_MORNING = { title: 'Ton matin est prêt', body: 'À lire dans Impera' } as const;

/**
 * What her phone says of her morning, or null when it has nothing to say: a day without a sale and nothing waiting never
 * rings. Never « 0 € », never less than usual, never her month's total (avis Sécurité, 24/12).
 */
export function creatorMorningMessage(
  morning: CreatorMorning,
  context: {
    /** Her story of the day is still to do. */
    readonly storyWaits: boolean;
    readonly now: Date;
    readonly timeZone: string;
  },
): PushMessage | null {
  const say = (title: string, body?: string): PushMessage => ({
    title,
    ...(body !== undefined && { body }),
    url: HER_PAGE,
    tag: TAG,
  });
  const story = context.storyWaits ? STORY : undefined;
  if (!morning.complete) return story === undefined ? null : say('Ton bilan d’hier arrive', story);
  const { day, creatorMinor, currency, sinceMidnightMinor } = morning;
  const hers = shortAmount(creatorMinor, currency);
  if (morning.passedLastMonth && day !== monthEnd(day))
    return say(
      `Tu as déjà dépassé ${monthName(shiftDay(monthStart(day), -1))}`,
      'Et le mois n’est pas fini.',
    );
  if (morning.bestOfMonth)
    return say(`Ta meilleure journée ${deMonth(monthName(day))}`, `${hers} pour toi hier. Bravo.`);
  const more = shortAmount(sinceMidnightMinor, currency);
  const when = hourAt(context.now, context.timeZone) < 12 ? 'cette nuit' : 'aujourd’hui';
  if (creatorMinor > 0)
    return say(
      `Hier, ${hers} pour toi`,
      sinceMidnightMinor > 0 ? `Et ${when}, déjà ${more} de plus.` : undefined,
    );
  if (sinceMidnightMinor > 0) return say('Un jour calme hier', `Et ${when}, déjà ${more} pour toi.`);
  return story === undefined ? null : say('Un jour calme hier', story);
}
