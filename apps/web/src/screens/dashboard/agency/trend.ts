import type { AgencyInsights, AgencyMeasure } from '@impera/contracts';

import { objectiveEuros, wholeEuros } from './Objectives';
import { CONCLUDE_MIN_SALES, shiftDay, shortDate, spanText } from './period';
import { named, sinceWords, versusName } from './quay-money';
import { changeOf, frNumber, hoursLabel, WEEKDAYS_SHORT } from './view';

import type { GoalWords } from '@/shell/figures/period/PeriodChart';
import type { IconName } from '@/shell/icons';

/*
 * What the Dashboard's curves say (maquette « façon Reveal », Charles 24/12/2026): the revenue, the four figures under
 * it, how each stands against the period before, the objective's day. The server computes every figure, these are
 * the words. Pure, so every sentence is tested.
 */

export type MeasureKey = 'revenue' | 'basket' | 'sales' | 'firstPurchases' | 'newSubscribers';

export interface Measure {
  readonly key: MeasureKey;
  readonly label: string;
  readonly icon: IconName;
  /** Null when nothing reads it yet (the platform's statistics never came). */
  readonly read: AgencyMeasure | null;
  readonly format: (value: number) => string;
  /** The scale's words on a phone, without their unit. */
  readonly brief: (value: number) => string;
  /** A projection, never to the unit. */
  readonly about: (value: number) => string;
  /** One euro, one sale: the scale's finest step. */
  readonly unit: number;
  /** A mean does not add up: it reads step by step only. */
  readonly mean: boolean;
}

/** « ≈ 3 200 »: to 50 past a thousand, to 10 past a hundred. */
function aboutNumber(value: number): number {
  const to = value >= 1000 ? 50 : value >= 100 ? 10 : 1;
  return Math.round(value / to) * to;
}

const count = (value: number): string => frNumber(value, { maximumFractionDigits: value < 10 ? 1 : 0 });
/** On a phone's scale: « 7 500 », then « 10 k », « 12,5 k ». */
const short = (value: number): string =>
  value < 10_000 ? count(value) : `${frNumber(value / 1000, { maximumFractionDigits: 1 })}\u00a0k`;
const MONEY = {
  format: wholeEuros,
  brief: (cents: number): string => short(Math.round(cents / 100)),
  about: (cents: number): string => `≈\u00a0${wholeEuros(aboutNumber(cents / 100) * 100)}`,
  unit: 100,
};
const COUNT = {
  format: count,
  brief: short,
  about: (value: number): string => `≈\u00a0${frNumber(aboutNumber(value))}`,
  unit: 1,
};

/** The revenue, then the four cards in their order. */
export function measuresOf({ trend }: Pick<AgencyInsights, 'trend'>): readonly [Measure, ...Measure[]] {
  return [
    {
      key: 'revenue',
      label: 'Chiffre d’affaires',
      icon: 'money',
      read: trend.revenue,
      mean: false,
      ...MONEY,
    },
    { key: 'basket', label: 'Panier moyen', icon: 'basket', read: trend.basket, mean: true, ...MONEY },
    { key: 'sales', label: 'Ventes', icon: 'sales', read: trend.sales, mean: false, ...COUNT },
    {
      key: 'firstPurchases',
      label: 'Premiers achats',
      icon: 'firstPurchase',
      read: trend.firstPurchases,
      mean: false,
      ...COUNT,
    },
    {
      key: 'newSubscribers',
      label: 'Nouveaux abonnés',
      icon: 'newSubscriber',
      read: trend.newSubscribers,
      mean: false,
      ...COUNT,
    },
  ];
}

/** The period is one day, read by its hours; the 1st of a month is a month still. */
const oneDay = ({ trend }: Pick<AgencyInsights, 'trend'>): boolean => trend.unit === 'hour';
/** The period holds today as its last day read. */
const running = ({ to, span }: Pick<AgencyInsights, 'to' | 'span'>): boolean => to === span.today;

/** « décembre » and « novembre », « cette semaine » and « la semaine passée », « aujourd’hui » and « hier ». */
export function periodNames(insights: AgencyInsights): { readonly now: string; readonly before: string } {
  const { span, from, to, previousFrom, trend } = insights;
  if (oneDay(insights) && running(insights))
    return {
      now: 'aujourd’hui',
      before: previousFrom === shiftDay(from, -1) ? 'hier' : shortDate(previousFrom),
    };
  if (span.unit === 'week' && running(insights))
    return {
      now: 'cette semaine',
      before:
        previousFrom === shiftDay(from, -7)
          ? 'la semaine passée'
          : spanText(previousFrom, trend.previousEnd, span.today),
    };
  return {
    now: named(span.unit, from, to, span.today),
    before: named(span.unit, previousFrom, trend.previousEnd, span.today),
  };
}

/** « que novembre », « qu’hier ». */
const than = (name: string): string => (/^[aeiouyâàéèêîôûh]/u.test(name) ? `qu’${name}` : `que ${name}`);

/** « sur novembre à la même date », « sur la semaine passée au même jour », « sur hier à la même heure ». */
function versusWords(insights: AgencyInsights, before: string): string {
  if (before === 'la semaine passée') return `sur ${before}${insights.span.partial ? ' au même jour' : ''}`;
  if (oneDay(insights) && running(insights))
    return `sur ${/^\d/u.test(before) ? 'le ' : ''}${before} à la même heure`;
  return `sur ${versusName(insights)}`;
}

/** « sur nov. », « en 7 jours »: a phone's card has room for no more. */
function versusBrief({ span, previousFrom }: AgencyInsights, before: string): string {
  if (span.unit === 'month')
    return `sur ${new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' }).format(new Date(`${previousFrom}T12:00:00Z`))}`;
  if (before === 'la semaine passée') return 'en 7 jours';
  return 'sur l’autre';
}

export type Standing =
  /** How far from the period before, in whole percent, never zero. */
  | { readonly kind: 'moved'; readonly change: number; readonly text: string }
  | { readonly kind: 'said'; readonly text: string };

/** Why the period cannot be compared yet, whatever the figure; null when it can. */
function tooSoon(insights: AgencyInsights): string | null {
  const { totals, trend, span } = insights;
  if (trend.unit === 'day')
    return span.partial && trend.revenue.steps.length < 2 ? 'Trop tôt pour comparer' : null;
  // One day's sales are few: a share of them says nothing (ADR 0092 § 5).
  return Math.min(totals.current.sales, totals.previous.sales) < CONCLUDE_MIN_SALES
    ? 'Trop peu de ventes pour comparer'
    : null;
}

/** How the figure on the large chart stands against the period before. */
export function standingOf(insights: AgencyInsights, measure: Measure): Standing {
  const { before } = periodNames(insights);
  const total = measure.read?.total ?? null;
  if (total === null || total <= 0)
    return {
      kind: 'said',
      text: !running(insights)
        ? 'Rien sur la période.'
        : measure.key === 'revenue'
          ? 'La courbe s’allume à la première vente.'
          : 'Rien pour l’instant.',
    };
  const soon = tooSoon(insights);
  if (soon !== null)
    return { kind: 'said', text: oneDay(insights) && before === 'hier' ? `${soon} à hier` : soon };
  const { registerSince, previousFrom } = insights;
  if (registerSince !== null && registerSince > previousFrom && measure.key !== 'newSubscribers')
    return { kind: 'said', text: sinceWords(registerSince) ?? '' };
  const change = changeOf(total, measure.read?.previousTotal ?? 0);
  if (change === null) return { kind: 'said', text: 'Rien à comparer pour l’instant' };
  if (change === 0) return { kind: 'said', text: `Pareil ${than(before)}` };
  return { kind: 'moved', change, text: versusWords(insights, before) };
}

/** The same on a card, in fewer words; `brief` on a phone. */
export function cardStanding(insights: AgencyInsights, measure: Measure, brief: boolean): Standing {
  if (measure.read === null) return { kind: 'said', text: 'pas encore lus' };
  const standing = standingOf(insights, measure);
  const { before } = periodNames(insights);
  if (standing.kind === 'moved')
    return { ...standing, text: brief ? versusBrief(insights, before) : `sur ${before}` };
  if ((measure.read.total ?? 0) <= 0)
    return { kind: 'said', text: running(insights) ? 'rien pour l’instant' : 'rien sur la période' };
  if (tooSoon(insights) !== null)
    return { kind: 'said', text: oneDay(insights) ? 'trop peu pour comparer' : 'trop tôt pour comparer' };
  return standing.text.startsWith('Pareil')
    ? { kind: 'said', text: standing.text.toLocaleLowerCase('fr') }
    : { kind: 'said', text: 'rien à comparer' };
}

/** The four cards draw a curve: two whole days at least, and never the hours of one day. */
export const drawsCurves = ({ trend, to, span }: AgencyInsights): boolean =>
  trend.unit === 'day' && trend.revenue.steps.length - (to === span.today ? 1 : 0) >= 2;

/**
 * A card's small curve: the mean of the last seven days at each whole day, so a single good day is no trend; on a week
 * or less, the days themselves before the whole of the one compared.
 */
export function smallCurveOf(
  insights: AgencyInsights,
  read: AgencyMeasure,
): {
  readonly now: AgencyMeasure['steps'];
  readonly before: AgencyMeasure['steps'];
  readonly weekly: boolean;
} {
  if (insights.trend.slots > 7) return { now: read.weekly, before: read.previousWeekly, weekly: true };
  const gone = running(insights) ? read.steps.slice(0, -1) : read.steps;
  return { now: gone, before: read.previousSteps, weekly: false };
}

/** « Mer. 23 déc. », « 21 h – 22 h »: a step of the period. */
export function stepTitle({ trend, from }: AgencyInsights, index: number): string {
  if (trend.unit === 'hour') return hoursLabel(index);
  const day = shiftDay(from, index);
  const weekday = WEEKDAYS_SHORT[(new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7] ?? '';
  return `${weekday}. ${shortDate(day)}`;
}

/** The same step of the period compared: « 23 nov. ». */
export const beforeTitle = (insights: AgencyInsights, index: number): string =>
  insights.trend.unit === 'hour'
    ? periodNames(insights).before
    : shortDate(shiftDay(insights.previousFrom, index));

/** The dates under the chart: a month's fives, a week's days, a day's sixes, five dates of any other. */
export function ticksOf(insights: AgencyInsights, narrow: boolean): { index: number; text: string }[] {
  const { trend, span, from } = insights;
  const last = trend.slots - 1;
  if (trend.unit === 'hour')
    return [0, 6, 12, 18, 23].map((index) => ({ index, text: `${String(index)}\u00a0h` }));
  if (span.unit === 'month')
    return [0, 4, 9, 14, 19, last].map((index) => ({ index, text: String(index + 1) }));
  if (last < 7)
    return Array.from({ length: trend.slots }, (_, index) => ({
      index,
      text: stepTitle(insights, index).replace(/ .*/u, '').toLocaleLowerCase('fr'),
    }));
  const parts = narrow ? 2 : 4;
  return Array.from({ length: parts + 1 }, (_, i) => Math.round((i * last) / parts)).map((index) => ({
    index,
    text: shortDate(shiftDay(from, index)),
  }));
}

/** « Objectif 2 900 € », then « atteint vers le 29 déc. », « passé le 17 déc. » or « il manquera ≈ 400 € ». */
export function goalWordsOf({ trend }: Pick<AgencyInsights, 'trend'>): GoalWords | null {
  const { goalMinor, reachedOn, expectedOn, shortMinor } = trend.aim;
  if (goalMinor === null) return null;
  const { projected } = trend.revenue;
  const over = projected === null;
  // What the objective lacks reads off the projection as it is written: « ≈ 2 000 € » of 2 900 € lacks 900 €.
  const gap = over ? 0 : goalMinor - aboutNumber(projected / 100) * 100;
  const lacking =
    shortMinor === null ? null : over ? wholeEuros(shortMinor) : MONEY.about(gap > 0 ? gap : shortMinor);
  return {
    name: `Objectif ${objectiveEuros(goalMinor)}`,
    words:
      reachedOn !== null
        ? `passé le ${shortDate(reachedOn)}`
        : expectedOn !== null
          ? `atteint vers le ${shortDate(expectedOn)}`
          : lacking === null
            ? null
            : `${over ? 'manqué de' : 'il manquera'} ${lacking}`,
    brief:
      reachedOn !== null
        ? 'passé'
        : expectedOn !== null
          ? shortDate(expectedOn)
          : lacking === null
            ? null
            : `${over ? 'manqué de' : 'manque'} ${lacking}`,
  };
}

export interface Fact {
  readonly before?: string;
  readonly value: string;
  readonly after: string;
}

/**
 * Beside the figure: what each day left has to bring, on the days of a month with an objective; otherwise today and
 * yesterday, left out when the morning's point already says them (`said`).
 */
export function factsOf(insights: AgencyInsights, measure: Measure, byStep: boolean, said: boolean): Fact[] {
  const { trend } = insights;
  const need = trend.aim.neededPerDayMinor;
  const steps = measure.read?.steps ?? [];
  if (byStep && measure.key === 'revenue' && need !== null && steps.length > 1)
    return [{ before: 'Il faut', value: wholeEuros(need), after: 'par jour pour l’objectif' }];
  if (trend.unit === 'hour' || !running(insights) || steps.length < 2) return [];
  if (measure.key === 'revenue' && said) return [];
  return [
    { value: steps.at(-1), after: 'aujourd’hui' },
    { value: steps.at(-2), after: 'hier' },
  ].flatMap(({ value, after }) => (value == null ? [] : [{ value: measure.format(value), after }]));
}
