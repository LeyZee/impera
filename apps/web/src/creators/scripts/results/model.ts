import type { ScriptPerformanceDto, ScriptPerformanceList, ScriptStepPerformance } from '@impera/contracts';

/** The one that brings the most per fan, once enough fans played it; the server gives them in that order. */
export const bestOf = (list: ScriptPerformanceList): ScriptPerformanceDto | null =>
  list.scripts.find((script) => script.revenuePerFanMinor !== null && script.revenuePerFanMinor > 0) ?? null;

/** Whether two at least say what they bring: one figure compares with nothing, whatever the others will bring. */
export const compares = (list: ScriptPerformanceList): boolean =>
  list.scripts.filter((script) => script.revenuePerFanMinor !== null).length > 1;

/** « 19 € »: whole, as the Dashboard says money. */
const amount = (minor: number, currency: ScriptPerformanceDto['currency']): string =>
  new Intl.NumberFormat('fr-FR', { style: 'currency', currency, maximumFractionDigits: 0 }).format(
    minor / 100,
  );

export const perFanText = (script: ScriptPerformanceDto): string | null =>
  script.revenuePerFanMinor === null ? null : amount(script.revenuePerFanMinor, script.currency);

export const percentText = (rate: number): string => `${String(Math.round(rate * 100))}\u00a0%`;

/**
 * The step that convinces the least: the paid one whose buyers are the fewest of those who received it, when two at least
 * have a rate. One rate alone compares with nothing. A rate, never the most fans lost: the first step sees the most.
 */
export function weakestStep(steps: readonly ScriptStepPerformance[]): ScriptStepPerformance | null {
  const rated = steps.filter((step) => step.purchaseRate !== null);
  if (rated.length < 2) return null;
  return rated.reduce((low, step) => ((step.purchaseRate ?? 1) < (low.purchaseRate ?? 1) ? step : low));
}

/** The fans the paid steps start from: the one scale of every bar, so that the fall reads from one line to the next. */
export const startOf = (steps: readonly ScriptStepPerformance[]): number =>
  Math.max(1, ...steps.map((step) => step.sent));

export const stepName = (step: Pick<ScriptStepPerformance, 'rank'>): string =>
  `Étape ${String(step.rank + 1)}`;

/** « 34 fans, 210 € en tout ». */
export const totalText = (script: ScriptPerformanceDto): string =>
  `${String(script.fans)} ${script.fans > 1 ? 'fans' : 'fan'}, ${amount(script.revenueMinor, script.currency)} en tout`;

/** What the door to her results says without opening it. */
export function resultsState(list: ScriptPerformanceList): {
  readonly text: string;
  readonly warn: boolean;
  readonly long?: boolean;
} {
  if (list.scripts.length === 0) return { text: 'Aucun script dans Reveal', warn: false };
  const best = bestOf(list);
  return best === null
    ? { text: 'Pas encore assez de fans', warn: false }
    : {
        text: `${best.name}${compares(list) ? ' en tête' : ''}, ${perFanText(best) ?? ''} par fan`,
        warn: false,
        long: true,
      };
}
