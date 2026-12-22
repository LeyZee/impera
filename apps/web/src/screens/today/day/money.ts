import type { CreatorEarnings, Currency } from '@impera/contracts';

import { addDays } from '@/scheduling/time';
import { shortDate } from '@/screens/dashboard/agency/period';
import { sinceWords } from '@/screens/dashboard/agency/quay-money';
import { amountOf } from '@/screens/sales/view';
import type { QuayStep } from '@/shell/figures/quay/Quay';

/*
 * What her sales leave her, as « Le canal » draws it on her Aujourd'hui (maquette validée par Charles le 22/12): today's
 * part in ink, the month's running total in neon, the month before at the same day. Every amount is the server's. Pure.
 */

export interface HerMonth {
  /** « 24 € », « 24 € et 5 $ »: today's part, every currency she sold in. */
  readonly today: string;
  /** « 499 € ce mois-ci ». */
  readonly month: string;
  /** « 86 € de plus que novembre au même jour »; why not, when her register covers only part of it; null with nothing to compare. */
  readonly against: string | null;
  readonly currency: Currency;
  readonly steps: readonly QuayStep[];
  readonly before: readonly number[] | null;
  readonly names: { readonly now: string; readonly before: string };
  readonly axis: readonly string[];
}

const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' });
const at = (day: string): Date => new Date(`${day}T00:00:00Z`);

interface Part {
  readonly currency: Currency;
  readonly creatorMinor: number;
}

function said(parts: readonly Part[]): string {
  if (parts.length === 0) return amountOf(0, 'EUR');
  return parts.map((part) => amountOf(part.creatorMinor, part.currency)).join(' et ');
}

/** The running total of her part in one currency, one step a day from the first of the month. */
function running(earnings: CreatorEarnings, currency: Currency, length: number): number[] {
  let total = 0;
  return Array.from({ length }, (_, index) => {
    const day = addDays(earnings.from, index);
    total += earnings.days.find((one) => one.day === day && one.currency === currency)?.creatorMinor ?? 0;
    return total;
  });
}

const lengthOf = (earnings: CreatorEarnings): number => Number(earnings.to.slice(8));

/** The curve is in one currency, the euro when she sold in it; the words say them all. */
const currencyOf = (earnings: CreatorEarnings): Currency =>
  earnings.totals.find((total) => total.currency === 'EUR')?.currency ??
  earnings.totals[0]?.currency ??
  'EUR';

export function herMonth(month: CreatorEarnings, previous: CreatorEarnings | null, today: string): HerMonth {
  const currency = currencyOf(month);
  // The curve stops at today; a month read just past its end stops at its last day.
  const days = Math.min(today < month.from ? 1 : Number(today.slice(8)), lengthOf(month));
  const totals = running(month, currency, days);
  // A shorter month before holds its last total: the 31st compares with the 30th.
  // Her register begun after that month did: half a month is not a month to compare with (ADR 0146 § 4).
  const whole = previous !== null && month.since !== null && month.since <= previous.from;
  const past = !whole ? [] : running(previous, currency, Math.min(days, lengthOf(previous)));
  const last = past.at(-1) ?? 0;
  const before =
    last > 0 && past.length > 0 ? [...past, ...Array.from({ length: days - past.length }, () => last)] : null;
  const name = MONTH.format(at(month.from));
  const beforeName = MONTH.format(at(previous?.from ?? addDays(month.from, -1)));
  const gap = (totals.at(-1) ?? 0) - last;
  const whom = `${/^[ao]/u.test(beforeName) ? 'qu’' : 'que '}${beforeName} au même jour`;
  const lastDay = addDays(month.from, days - 1);
  // A gap is read at a glance, to the euro; her part stays exact.
  return {
    today: said(month.days.filter((one) => one.day === today)),
    month: `${said(month.totals)} ce mois-ci`,
    against:
      before === null
        ? previous !== null && previous.days.length > 0 && !whole
          ? sinceWords(month.since)
          : null
        : Math.abs(gap) < 50
          ? `Autant ${whom}`
          : `${amountOf(Math.round(Math.abs(gap) / 100) * 100, currency)} de ${gap > 0 ? 'plus' : 'moins'} ${whom}`,
    currency,
    steps: totals.map((total, index) => {
      const day = addDays(month.from, index);
      return { key: day, title: shortDate(day), total };
    }),
    before: before !== null && before.length > 1 ? before : null,
    names: { now: name, before: beforeName },
    axis: days === 1 ? [shortDate(month.from)] : [shortDate(month.from), shortDate(lastDay)],
  };
}

/** « Bonsoir Lina », from six in the evening to five in the morning; « Bonjour » alone for an account without a name. */
export function greeting(name: string, hour: number): string {
  const first = name.trim().split(/\s+/u)[0] ?? '';
  const word = hour >= 18 || hour < 5 ? 'Bonsoir' : 'Bonjour';
  return first === '' ? word : `${word} ${first}`;
}
