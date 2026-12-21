import type { AgencyInsights } from '@impera/contracts';

import { wholeEuros } from './Objectives';
import type { Pace } from './owner';
import { comparable, monthLabel, periodStart, readName, spanText } from './period';
import { shareOf } from './view';

/*
 * What the Dashboard's hero says beside its curve (« Le canal », Charles 22/12): the period's revenue, how far it is
 * from the days compared in euros, and where the month stands against its objective. Pure, so every sentence is tested.
 */

type Compared = Pick<AgencyInsights, 'span' | 'previousFrom' | 'previousTo'>;

const lowerFirst = (text: string): string => text.charAt(0).toLocaleLowerCase('fr') + text.slice(1);

/** « décembre », « décembre 2025 »: a month inside a sentence, its year only when it is not today's. */
function monthWord(day: string, today: string): string {
  const name = lowerFirst(monthLabel(day));
  return day.slice(0, 4) === today.slice(0, 4) ? name.replace(/ \d{4}$/u, '') : name;
}

/** The period read, inside a sentence: « décembre », « 9–15 nov. », « aujourd’hui ». */
export function periodWord(insights: Pick<AgencyInsights, 'span' | 'from' | 'to'>): string {
  return insights.span.unit === 'month'
    ? monthWord(insights.from, insights.span.today)
    : lowerFirst(readName(insights));
}

/** The days compared, as the legend names them: « novembre », « 9–15 nov. ». */
export function comparedWord(insights: Compared): string {
  const { span, previousFrom, previousTo } = insights;
  return span.unit === 'month' && periodStart('month', previousFrom) === previousFrom
    ? monthWord(previousFrom, span.today)
    : spanText(previousFrom, previousTo, span.today);
}

/** « que novembre au même jour », « qu’octobre », « que les 9–15 nov. », « que le 14 nov. ». */
function thanCompared(insights: Compared): string {
  const { span, previousFrom, previousTo } = insights;
  const word = comparedWord(insights);
  if (span.unit === 'month' && periodStart('month', previousFrom) === previousFrom) {
    const than = /^[aeiouéè]/u.test(word) ? `qu’${word}` : `que ${word}`;
    return span.partial ? `${than} au même jour` : than;
  }
  return previousFrom === previousTo ? `que le ${word}` : `que les ${word}`;
}

/** The change in euros against the days compared; null when the register does not reach back to them. */
export interface Gap {
  readonly amount: string;
  readonly against: string;
}

export function gapOf(insights: Compared & Pick<AgencyInsights, 'registerSince' | 'totals'>): Gap | null {
  if (!comparable(insights)) return null;
  const change = insights.totals.current.revenueMinor - insights.totals.previous.revenueMinor;
  return {
    amount: change === 0 ? 'Autant' : `${wholeEuros(Math.abs(change))} de ${change > 0 ? 'plus' : 'moins'}`,
    against: thanCompared(insights),
  };
}

/** « 72 % de l’objectif »: the real share, past 100 once the objective is passed. */
export const goalWord = (pace: Pace): string =>
  `${String(shareOf(pace.revenueMinor, pace.goalMinor))}\u00a0% de l’objectif`;

/** « 38 € aujourd’hui, 89 € hier »; null when the period read does not hold today, or is today alone. */
export function todayWord(
  insights: Pick<AgencyInsights, 'span' | 'from' | 'to'>,
  today: { readonly today: number; readonly yesterday: number | null } | null,
): { readonly today: string; readonly yesterday: string | null } | null {
  const { from, to, span } = insights;
  if (today === null || from === to || span.today < from || span.today > to) return null;
  return {
    today: wholeEuros(today.today),
    yesterday: today.yesterday === null ? null : wholeEuros(today.yesterday),
  };
}
