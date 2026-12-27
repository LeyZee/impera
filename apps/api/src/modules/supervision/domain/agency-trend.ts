import type { AgencyAim, AgencyInsights, AgencyMeasure, AgencySpan, AgencyTrend } from '@impera/contracts';

import {
  agencyReadFrom,
  dayCount,
  daysBetween,
  hourIn,
  LAST_DAYS,
  periodAround,
  shiftDay,
  toEur,
  WEEKLY_DAYS,
  type AgencyCreatorRead,
  type AgencyRange,
  type HourSum,
} from './agency-insights';
import type { UsdRate } from './fan-ranking';

/**
 * The Dashboard's curves (maquette « façon Reveal », 24/12/2026): the period's steps beside the whole of the one before,
 * their weekly means, the projection and the objective's day. Pure, over what `agencyInsights` already reads.
 */

/** A day no register reaches is not a day at zero: null, and out of every sum and mean. */
type Step = number | null;

interface DaySum {
  eur: number;
  usd: number;
  /** Sales less the refunded ones. */
  kept: number;
}

const sum = (values: readonly Step[]): number => values.reduce<number>((total, one) => total + (one ?? 0), 0);
const whole = (values: readonly Step[]): number | null =>
  values.length === 0 || values.includes(null) ? null : sum(values);
const hundredth = (value: number): number => Math.round(value * 100) / 100;

/** What a figure is made of, day by day: its amount, over its weight when it is a mean (the basket: money over sales). */
interface Read {
  readonly amount: (day: string) => Step;
  readonly weight?: (day: string) => Step;
  readonly round: (value: number) => number;
}

/** The days a figure is measured over: the period's, the whole comparison's, and the day under way. */
interface Days {
  readonly current: readonly string[];
  readonly previous: readonly string[];
  readonly today: string;
  /** The days of the whole period, those to come included. */
  readonly slots: number;
}

function over(read: Read, days: readonly string[], all: boolean): number | null {
  const amounts = days.map(read.amount);
  const amount = all ? whole(amounts) : amounts.some((one) => one !== null) ? sum(amounts) : null;
  if (amount === null || read.weight === undefined) return amount;
  const weight = sum(days.map(read.weight));
  return weight > 0 ? read.round(amount / weight) : null;
}

/** The mean of the seven days ending on `day`, those no register reaches left out. */
function weeklyAt(read: Read, day: string): number | null {
  const days = daysBetween(shiftDay(day, 1 - WEEKLY_DAYS), day);
  if (read.weight !== undefined) return over(read, days, false);
  const known = days.map(read.amount).filter((one) => one !== null);
  return known.length === 0 ? null : read.round(sum(known) / known.length);
}

function measure(read: Read, { current, previous, today, slots }: Days): AgencyMeasure {
  const total = over(read, current, false);
  const same = previous.slice(0, current.length);
  const gone = current.filter((day) => day !== today);
  return {
    total,
    previousTotal: over(read, same, true),
    previousWhole: over(read, previous, true),
    steps: current.map((day) => over(read, [day], true)),
    previousSteps: previous.map((day) => over(read, [day], true)),
    average:
      total === null
        ? null
        : read.weight === undefined
          ? read.round(total / Math.max(1, current.length))
          : total,
    projected: read.weight === undefined ? projectionOf(total, current.length, slots) : null,
    weekly: gone.map((day) => weeklyAt(read, day)),
    previousWeekly: previous.slice(0, gone.length).map((day) => weeklyAt(read, day)),
  };
}

/** The last day of the whole comparison: `previousTo` is cut at as many days as the period has gone. */
function comparisonEnd(range: AgencyRange, span: AgencySpan): string {
  if (!span.partial) return range.previousTo;
  if (span.unit === 'week' || span.unit === 'month') return periodAround(span.unit, range.previousFrom).to;
  return shiftDay(range.previousFrom, dayCount(range.from, span.end) - 1);
}

/** Where a total over `gone` days ends over `slots`, at the same pace; null when there is no pace to follow yet. */
function projectionOf(total: number | null, gone: number, slots: number): number | null {
  return total === null || total <= 0 || gone < 2 || gone >= slots
    ? null
    : Math.round((total * slots) / gone);
}

/** The objective of a period of `slots` days, `steps` of them gone (amounts in euro cents). */
export function aimOf(input: {
  readonly from: string;
  readonly slots: number;
  readonly steps: readonly Step[];
  readonly totalMinor: number;
  readonly goalMinor: number | null;
}): AgencyAim {
  const { from, slots, steps, totalMinor, goalMinor } = input;
  const gone = steps.length;
  const running = gone < slots;
  const projected = projectionOf(totalMinor, gone, slots);
  const none = { goalMinor, reachedOn: null, expectedOn: null, shortMinor: null, neededPerDayMinor: null };
  if (goalMinor === null) return none;
  // A period that ends under its objective after a refund has not passed it.
  if (totalMinor >= goalMinor) {
    let cumulated = 0;
    const at = steps.findIndex((one) => (cumulated += one ?? 0) >= goalMinor);
    return { ...none, reachedOn: shiftDay(from, at < 0 ? gone - 1 : at) };
  }
  const end = running ? projected : totalMinor;
  const inTime = projected !== null && projected >= goalMinor;
  return {
    ...none,
    expectedOn: inTime
      ? shiftDay(from, Math.min(slots, Math.ceil((goalMinor * gone) / totalMinor)) - 1)
      : null,
    shortMinor: end === null || end >= goalMinor ? null : goalMinor - end,
    neededPerDayMinor: running ? Math.ceil((goalMinor - totalMinor) / (slots - gone)) : null,
  };
}

/** The objective the whole revenue is held to: none when a creator who sold has no objective of her own. */
function goalOf(objectives: AgencyInsights['objectives']): number | null {
  const goalMinor = objectives?.objectiveMinor ?? 0;
  if (objectives === null || goalMinor <= 0) return null;
  const outside = objectives.creators.some((one) => one.objectiveMinor === null && one.revenueMinor !== 0);
  return outside ? null : goalMinor;
}

/** The 24 hours of a day, refunds taken off their sale's hour, in euro cents. */
function hoursOf(reads: readonly (readonly HourSum[])[], rate: UsdRate | null): number[] {
  const pots = Array.from({ length: 24 }, (): [number, number] => [0, 0]);
  for (const one of reads.flat()) {
    const pot = pots[one.hour];
    if (pot !== undefined) pot[one.currency === 'USD' ? 1 : 0] += one.grossMinor - one.refundedMinor;
  }
  return pots.map(([eur, usd]) => eur + toEur(usd, rate));
}

export function agencyTrend(input: {
  readonly span: AgencySpan;
  readonly range: AgencyRange;
  readonly creators: readonly AgencyCreatorRead[];
  readonly rate: UsdRate | null;
  readonly timeZone: string;
  readonly now: Date;
  /** The figures already read for the period (`agencyInsights`): the curves end on the same amounts. */
  readonly insights: Pick<AgencyInsights, 'totals' | 'objectives' | 'registerSince'>;
}): AgencyTrend {
  const { span, range, creators, rate, timeZone, now, insights } = input;
  const since = insights.registerSince;
  const byDay = new Map<string, DaySum>();
  const byCreator = new Map<string, Map<string, DaySum>>();
  const into = (map: Map<string, DaySum>, day: string): DaySum => {
    const found = map.get(day) ?? { eur: 0, usd: 0, kept: 0 };
    map.set(day, found);
    return found;
  };
  const firsts = new Map<string, number>();
  for (const creator of creators) {
    const mine = byCreator.get(creator.creatorId) ?? new Map<string, DaySum>();
    byCreator.set(creator.creatorId, mine);
    for (const row of creator.totals.rows) {
      for (const pot of [into(byDay, row.day), into(mine, row.day)]) {
        if (row.currency === 'USD') pot.usd += row.grossInclVatMinor;
        else pot.eur += row.grossInclVatMinor;
        if (row.currency !== 'USD' || rate !== null) pot.kept += row.sales - row.refunds;
      }
    }
    for (const one of creator.firstPurchases) firsts.set(one.day, (firsts.get(one.day) ?? 0) + one.fans);
  }
  const money = (one: DaySum | undefined): number => (one === undefined ? 0 : one.eur + toEur(one.usd, rate));
  const known =
    (value: (day: string) => number) =>
    (day: string): Step =>
      since === null || day < since ? null : value(day);
  const revenueOn = known((day) => money(byDay.get(day)));
  const keptOn = known((day) => byDay.get(day)?.kept ?? 0);

  const previousEnd = comparisonEnd(range, span);
  const days: Days = {
    current: daysBetween(range.from, range.to),
    previous: daysBetween(range.previousFrom, previousEnd),
    today: span.today,
    slots: dayCount(range.from, span.partial ? span.end : range.to),
  };
  const revenueMinor = insights.totals.current.revenueMinor;
  const cent = Math.round;
  const revenue: AgencyMeasure = {
    ...measure({ amount: revenueOn, round: cent }, days),
    // Dollars are converted once over the period, as the total beside the curve.
    total: revenueMinor,
    projected: projectionOf(revenueMinor, days.current.length, days.slots),
  };
  // The period itself, never the days gone: the 1st of a month is a month of one day, drawn over its thirty.
  const oneDay = days.slots === 1;
  const slots = oneDay ? 24 : days.slots;
  /** A count or a mean on one day has no curve: the register's hours carry the revenue alone. */
  const drawn = (one: AgencyMeasure): AgencyMeasure =>
    oneDay
      ? {
          ...one,
          // A day under way is not compared with a whole one.
          previousTotal: range.to === span.today ? null : one.previousTotal,
          steps: [],
          previousSteps: [],
          weekly: [],
          previousWeekly: [],
        }
      : one;

  return {
    unit: oneDay ? 'hour' : 'day',
    slots,
    previousEnd,
    revenue: oneDay ? hourly() : revenue,
    basket: drawn(measure({ amount: revenueOn, weight: keptOn, round: cent }, days)),
    sales: drawn(measure({ amount: keptOn, round: hundredth }, days)),
    firstPurchases: drawn(measure({ amount: known((day) => firsts.get(day) ?? 0), round: hundredth }, days)),
    newSubscribers: subscribers(),
    aim: oneDay
      ? aimOf({
          from: range.from,
          slots: 1,
          steps: [revenueMinor],
          totalMinor: revenueMinor,
          goalMinor: null,
        })
      : aimOf({
          from: range.from,
          slots,
          steps: revenue.steps,
          totalMinor: revenueMinor,
          goalMinor: goalOf(insights.objectives),
        }),
    lastDays: daysBetween(shiftDay(range.to, 1 - LAST_DAYS), range.to).map((day) => ({
      day,
      byCreator: creators
        .map((creator) => ({
          creatorId: creator.creatorId,
          revenueMinor: money(byCreator.get(creator.creatorId)?.get(day)),
        }))
        .filter((one) => one.revenueMinor !== 0),
    })),
  };

  function hourly(): AgencyMeasure {
    const gone = range.to === span.today ? hourIn(now, timeZone) + 1 : 24;
    const steps = hoursOf(
      creators.map((creator) => creator.hours),
      rate,
    ).slice(0, gone);
    const compared = since !== null && range.previousFrom >= since;
    const previousSteps = compared
      ? hoursOf(
          creators.map((creator) => creator.previousHours),
          rate,
        )
      : [];
    return {
      total: revenueMinor,
      previousTotal: compared ? sum(previousSteps.slice(0, gone)) : null,
      previousWhole: compared ? sum(previousSteps) : null,
      steps,
      previousSteps,
      average: Math.round(revenueMinor / gone),
      projected: null,
      weekly: [],
      previousWeekly: [],
    };
  }

  /** New subscribers, on the days every account seen in the snapshot has its line (ADR 0081 § 4). */
  function subscribers(): AgencyMeasure | null {
    const accounts = new Set<string>();
    const read = new Map<string, { accounts: number; fresh: number }>();
    const first = agencyReadFrom(range);
    for (const creator of creators) {
      for (const line of creator.stats) {
        if (line.day < first) continue;
        accounts.add(`${creator.creatorId}:${line.platformAccountId}`);
        const day = read.get(line.day) ?? { accounts: 0, fresh: 0 };
        read.set(line.day, { accounts: day.accounts + 1, fresh: day.fresh + line.newSubscribers });
      }
    }
    if (accounts.size === 0) return null;
    const amount = (day: string): Step => {
      const one = read.get(day);
      return one === undefined || one.accounts < accounts.size ? null : one.fresh;
    };
    const one = measure({ amount, round: hundredth }, days);
    // Days not read are in neither side: a hole would look like a fall.
    const even = days.current.every((day) => amount(day) !== null);
    const counted = days.current.filter((day) => amount(day) !== null).length;
    return drawn({
      ...one,
      previousTotal: even ? one.previousTotal : null,
      // Over the days read alone: today's line often comes the day after.
      average: one.total === null ? null : hundredth(one.total / Math.max(1, counted)),
      projected: days.current.length < days.slots ? projectionOf(one.total, counted, days.slots) : null,
    });
  }
}
