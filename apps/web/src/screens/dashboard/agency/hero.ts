import type { AgencyInsights } from '@impera/contracts';

import { objectiveEuros, wholeEuros } from './Objectives';
import type { Pace } from './owner';
import { shortDate } from './period';
import { sinceWords, versusName, type QuayMoney } from './quay-money';
import { changeOf, deltaText } from './view';

/*
 * What the Dashboard's hero says around its curve (« Le canal », Charles 22/12 and 23/12): today's own sales, how the
 * period stands against the one before, and what the whole period holds, so the curve stops at now. Pure, so every
 * sentence is tested.
 */

/** « 38 € » and « 89 € »; null when the period read does not hold today, or is today alone. */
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

export interface Versus {
  /** « +18 % »; null when the period before cannot be compared: `text` then says why. */
  readonly change: string | null;
  readonly up: boolean;
  readonly text: string;
}

/** « +18 % » « sur novembre à la même date »; null when there is nothing to compare with. */
export function versusOf(insights: AgencyInsights): Versus | null {
  const since = sinceWords(insights.registerSince);
  if (insights.registerSince !== null && insights.registerSince > insights.previousFrom)
    return since === null ? null : { change: null, up: false, text: since };
  const change = changeOf(insights.totals.current.revenueMinor, insights.totals.previous.revenueMinor);
  if (change === null) return null;
  return { change: deltaText(change), up: change > 0, text: `sur ${versusName(insights)}` };
}

const DAY_MS = 86_400_000;
const daysFrom = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;

export interface HeroSpan {
  readonly slots: number;
  readonly goal: number | null;
  readonly goalWord: string | null;
  readonly axis: readonly string[];
}

/** The whole period the curve runs in: its steps, its objective, its two ends in words. */
export function heroSpan(
  insights: Pick<AgencyInsights, 'from' | 'to' | 'span'>,
  money: Pick<QuayMoney, 'steps' | 'axis'>,
  pace: Pace | null,
): HeroSpan {
  const { from, to, span } = insights;
  if (from === to) return { slots: 24, goal: null, goalWord: null, axis: ['minuit', '24 h'] };
  const end = span.partial && span.end > to ? span.end : to;
  const ahead = pace !== null && pace.revenueMinor < pace.goalMinor;
  return {
    slots: Math.max(money.steps.length, daysFrom(from, end)),
    goal: pace?.goalMinor ?? null,
    goalWord: ahead ? `Objectif ${objectiveEuros(pace.goalMinor)}` : null,
    axis: end === to ? money.axis : [shortDate(from), shortDate(end)],
  };
}

/** « Objectif passé le 17 déc. »; null while it is ahead or none is set. */
export function passedWord(money: Pick<QuayMoney, 'steps'>, pace: Pace | null): string | null {
  if (pace === null) return null;
  const step = money.steps.find((one) => one.total >= pace.goalMinor);
  return step === undefined ? null : `Objectif passé le ${shortDate(step.key)}`;
}
