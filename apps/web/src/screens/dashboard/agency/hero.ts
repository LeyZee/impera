import type { AgencyInsights } from '@impera/contracts';

import { wholeEuros } from './Objectives';
import type { Pace } from './owner';
import { shareOf } from './view';

/*
 * What the Dashboard's hero says beside its curve (« Le canal », Charles 22/12): today's own sales, and where the
 * month stands against its objective. Pure, so every sentence is tested.
 */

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
