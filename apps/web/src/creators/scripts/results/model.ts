import type { ScriptPerformanceDto, ScriptPerformanceList, ScriptStepPerformance } from '@impera/contracts';

import { amountText } from '@/reports/model';

/** The one that brings the most per fan, once enough fans played it; the server gives them in that order. */
export const bestOf = (list: ScriptPerformanceList): ScriptPerformanceDto | null =>
  list.scripts.find((script) => script.revenuePerFanMinor !== null && script.revenuePerFanMinor > 0) ?? null;

export const perFanText = (script: ScriptPerformanceDto): string | null =>
  script.revenuePerFanMinor === null ? null : amountText(script.revenuePerFanMinor, script.currency);

export const percentText = (rate: number): string => `${String(Math.round(rate * 100))}\u00a0%`;

/**
 * Where the script loses the most: the paid step whose buyers are the fewest of those who received it, when two at
 * least have a rate. One rate alone compares with nothing.
 */
export function weakestStep(steps: readonly ScriptStepPerformance[]): ScriptStepPerformance | null {
  const rated = steps.filter((step) => step.purchaseRate !== null);
  if (rated.length < 2) return null;
  return rated.reduce((low, step) => ((step.purchaseRate ?? 1) < (low.purchaseRate ?? 1) ? step : low));
}

export const stepName = (step: Pick<ScriptStepPerformance, 'rank'>): string =>
  `Étape ${String(step.rank + 1)}`;

/** « 34 fans, 210,00 € en tout ». */
export const totalText = (script: ScriptPerformanceDto): string =>
  `${String(script.fans)} ${script.fans > 1 ? 'fans' : 'fan'}, ${amountText(script.revenueMinor, script.currency)} en tout`;

/** What the door to her results says without opening it. */
export function resultsState(list: ScriptPerformanceList): { readonly text: string; readonly warn: boolean } {
  if (list.scripts.length === 0) return { text: 'Aucun script dans Reveal', warn: false };
  const best = bestOf(list);
  return best === null
    ? { text: 'Pas encore assez de fans', warn: false }
    : { text: `${best.name} en tête, ${perFanText(best) ?? ''} par fan`, warn: false };
}
