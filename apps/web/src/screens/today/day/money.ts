import type { CreatorEarnings, Currency } from '@impera/contracts';

import { addDays } from '@/scheduling/time';
import { shortDate } from '@/screens/dashboard/agency/period';
import { sinceWords } from '@/screens/dashboard/agency/quay-money';
import { amountOf } from '@/screens/sales/view';
import type { QuayStep } from '@/shell/figures/quay/Quay';

/*
 * What her sales leave her, as « Le canal » draws it on her Aujourd'hui (maquettes validées par Charles les 22 et 23/12): her
 * part of the month in ink, its running total in neon up to today, the month before at the same day. Every amount is the server's. Pure.
 */

export interface HerMonth {
  /** « 499 € »: her part of the month in the currency of the curve, the one figure in large. */
  readonly total: string;
  /** Before the month's first sale. */
  readonly unsold: boolean;
  /** « 12 $ ce mois-ci » when she sold in another currency too: the figure in large leaves it out. */
  readonly beside: string | null;
  /** « 86 € de plus » « que novembre au même jour »; one sentence when her register covers only part of it. */
  readonly against: { readonly gap: string | null; readonly text: string; readonly up: boolean } | null;
  /** What stands beside, then « 24 € aujourd'hui », « 33 € hier »; none before the month's first sale. */
  readonly facts: readonly string[];
  readonly currency: Currency;
  readonly steps: readonly QuayStep[];
  readonly before: readonly number[] | null;
  /** The days of the whole month: the curve stops at today. */
  readonly slots: number;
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
  const none =
    month.totals.every((total) => total.creatorMinor === 0) && totals.every((total) => total === 0);
  const others = month.totals.filter((total) => total.currency !== currency && total.creatorMinor !== 0);
  const beside = none || others.length === 0 ? null : `${said(others)} ce mois-ci`;
  const partOf = (day: string): string =>
    said([...(previous?.days ?? []), ...month.days].filter((one) => one.day === day));
  // A gap is read at a glance, to the euro; her part stays exact.
  const against =
    before === null
      ? previous !== null && previous.days.length > 0 && !whole
        ? { gap: null, text: sinceWords(month.since) ?? '', up: false }
        : null
      : Math.abs(gap) < 50
        ? { gap: null, text: `Autant ${whom}`, up: false }
        : {
            gap: `${amountOf(Math.round(Math.abs(gap) / 100) * 100, currency)} de ${gap > 0 ? 'plus' : 'moins'}`,
            text: whom,
            up: gap > 0,
          };
  return {
    // Two amounts in large run out of a phone (recette 25/12).
    total: said(month.totals.filter((total) => total.currency === currency)),
    unsold: none,
    beside,
    against,
    facts: none
      ? []
      : [
          ...(beside === null ? [] : [beside]),
          `${partOf(today)} aujourd’hui`,
          // Yesterday was another month, not read: nothing is made up of it.
          ...(today > month.from || previous !== null ? [`${partOf(addDays(today, -1))} hier`] : []),
        ],
    currency,
    steps: totals.map((total, index) => {
      const day = addDays(month.from, index);
      return { key: day, title: shortDate(day), total };
    }),
    before: before !== null && before.length > 1 ? before : null,
    names: { now: name, before: beforeName },
    slots: lengthOf(month),
    axis: [shortDate(month.from), shortDate(month.to)],
  };
}

/** « Bonsoir Lina », from six in the evening to five in the morning; « Bonjour » alone for an account without a name. */
export function greeting(name: string, hour: number): string {
  const first = name.trim().split(/\s+/u)[0] ?? '';
  const word = hour >= 18 || hour < 5 ? 'Bonsoir' : 'Bonjour';
  return first === '' ? word : `${word} ${first}`;
}
