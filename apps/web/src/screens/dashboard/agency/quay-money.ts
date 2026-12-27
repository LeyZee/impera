import type { AgencyInsights } from '@impera/contracts';

import { wholeEuros } from './Objectives';
import { comparedTotals, pointsOf } from './OwnerMoney';
import { comparable, monthLabel, readName, shortDate, spanText } from './period';
import { euros, hoursLabel } from './view';

import type { QuayStep } from '@/shell/figures/quay/Quay';

/*
 * The money of a period as « Le canal » draws it: its running total up to now, the period compared, and the words
 * around them. Pure, for a creator's page as for the agency's.
 */

/** « décembre », « 14–20 déc. », « 21 déc. »: a period inside a sentence or under the water. */
export function named(unit: AgencyInsights['span']['unit'], from: string, to: string, today: string): string {
  if (unit !== 'month') return spanText(from, to, today);
  const label = monthLabel(from).toLocaleLowerCase('fr');
  return from.slice(0, 4) === today.slice(0, 4) ? label.replace(/ \d{4}$/u, '') : label;
}

/** The hour it is in the register's zone, 0 to 23. */
const hourIn = (now: Date, timeZone: string): number =>
  Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(now));

export interface QuayMoney {
  readonly label: string;
  readonly steps: readonly QuayStep[];
  readonly before: readonly number[] | null;
  readonly names: { readonly now: string; readonly before: string };
  readonly axis: readonly string[];
}

export function quayMoney(insights: AgencyInsights, now: Date): QuayMoney {
  const { span, from, to, previousFrom, previousTo } = insights;
  const oneDay = from === to;
  const all = pointsOf(insights);
  // The curve stops at now: a day still running has no hour to come on it.
  const points = oneDay && from === span.today ? all.slice(0, hourIn(now, insights.timeZone) + 1) : all;
  const first = points[0];
  const last = points.at(-1);
  const name = named(span.unit, from, to, span.today);
  const ends =
    first === undefined || last === undefined
      ? []
      : oneDay
        ? [hoursLabel(0), last.brief]
        : [shortDate(first.key), shortDate(last.key)];
  return {
    label: `Chiffre d’affaires cumulé, ${name} : ${euros(last?.total ?? 0)}`,
    steps: points.map(({ key, title, total }) => ({ key, title, total })),
    before: comparedTotals(insights, points.length),
    names: { now: name, before: named(span.unit, previousFrom, previousTo, span.today) },
    // The first day of a period has one date, not twice the same.
    axis: ends[0] === ends[1] ? ends.slice(0, 1) : ends,
  };
}

/** « Lu depuis le 21 nov., pas de comparaison »: half a period read is not one to compare with, and the screen says so. */
export const sinceWords = (since: string | null): string | null =>
  since === null ? null : `Lu depuis le ${shortDate(since)}, pas de comparaison`;

/** « 235 € de plus que novembre au même jour »; null when there is nothing to compare with. */
export function againstWords(insights: AgencyInsights): string | null {
  const { span, totals, previousFrom, previousTo } = insights;
  const before = totals.previous.revenueMinor;
  if (!comparable(insights)) return sinceWords(insights.registerSince);
  if (before <= 0) return null;
  const gap = totals.current.revenueMinor - before;
  const name = named(span.unit, previousFrom, previousTo, span.today);
  const whom =
    span.unit === 'month'
      ? `${/^[aeiouyâàéèêîôû]/u.test(name) ? 'qu’' : 'que '}${name}${span.partial ? ' au même jour' : ''}`
      : previousFrom === previousTo
        ? `que le ${name}${insights.from === span.today ? ', journée entière' : ''}`
        : `que du ${spanText(previousFrom, previousFrom, span.today)} au ${spanText(previousTo, previousTo, span.today)}`;
  // A gap is read at a glance, to the euro; the two amounts stay exact, in the figure and in the tip.
  if (Math.abs(gap) < 50) return `autant ${whom}`;
  return `${wholeEuros(Math.abs(gap))} de ${gap > 0 ? 'plus' : 'moins'} ${whom}`;
}

/** « novembre à la même date », « le 22 déc., journée entière »: what the period is read against, after « sur ». */
export function versusName({ span, from, previousFrom, previousTo }: AgencyInsights): string {
  const name = named(span.unit, previousFrom, previousTo, span.today);
  if (span.unit === 'month') return `${name}${span.partial ? ' à la même date' : ''}`;
  if (previousFrom === previousTo) return `le ${name}${from === span.today ? ', journée entière' : ''}`;
  return `la période du ${spanText(previousFrom, previousFrom, span.today)} au ${spanText(previousTo, previousTo, span.today)}`;
}

/** Today's own sales when the period runs to today over several days; null otherwise, the figure already says it. */
export function todayOf(insights: AgencyInsights): number | null {
  const last = insights.days.at(-1);
  return insights.from === insights.to || last?.day !== insights.span.today ? null : last.revenueMinor;
}

/** What « ce mois » is for the period read, at the end of a label: « Vendu ce mois ». */
export function spanWord(insights: AgencyInsights): string {
  const { span, to } = insights;
  if (to === span.today && span.unit === 'month') return 'ce mois';
  if (to === span.today && span.unit === 'week') return 'cette semaine';
  if (insights.from === span.today) return 'aujourd’hui';
  return span.unit === 'month' ? `en ${named('month', insights.from, to, span.today)}` : 'sur la période';
}

/** The button that opens the choice of the period, on a phone: « Décembre », « Cette semaine », « Aujourd’hui ». */
export function periodWord(insights: AgencyInsights): string {
  const { span, to } = insights;
  if (span.unit === 'week' && to === span.today) return 'Cette semaine';
  const name = span.unit === 'month' ? named('month', insights.from, to, span.today) : readName(insights);
  return name.charAt(0).toLocaleUpperCase('fr') + name.slice(1);
}
