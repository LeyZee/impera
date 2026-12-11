import type {
  TimeWasterGroup,
  TimeWasterGroupFigures,
  TimeWasterMeasureSetting,
  TimeWasterSetting,
} from '@impera/contracts';

/**
 * The measure of her time-waster rule against its control group (ADR 0135 § E, avenant du 10/12/2026): each fan who
 * entered the rule, in his group, and what he became since. Read from her records, never guessed: his first purchase
 * at her register, what he brought, his last message, what the AI cost for him.
 */
export interface TimeWasterEntry {
  readonly group: TimeWasterGroup;
  readonly enteredAt: Date;
  /** His first purchase after entering, if any. */
  readonly firstPurchaseAt: Date | null;
  /** What he brought within 60 days of entering, net of refunds, in euro cents. */
  readonly revenue60Minor: number;
  /** His last message within his month after entering, if any. */
  readonly lastMessageInMonthAt: Date | null;
  /** What the AI cost for him within his month after entering, in millionths of a dollar. */
  readonly aiCost30MicroUsd: number;
}

/** Her rule as stored and every fan who entered it. */
export interface TimeWasterMeasureRead {
  readonly setting: TimeWasterSetting | undefined;
  readonly entries: readonly TimeWasterEntry[];
}

export interface TimeWasterComparison {
  readonly treated: TimeWasterGroupFigures;
  readonly control: TimeWasterGroupFigures;
  /** Both groups have the fans asked for, past their month: the comparison may be read. */
  readonly enough: boolean;
  /** The treated group lost more fans than the control by more than the points allowed (§ E 22). */
  readonly stop: boolean;
}

const DAY_MS = 86_400_000;
const MONTH_DAYS = 30;
const REVENUE_DAYS = 60;

export function compareTimeWasterGroups(
  entries: readonly TimeWasterEntry[],
  measure: TimeWasterMeasureSetting,
  now: Date,
): TimeWasterComparison {
  const treated = entries.filter((entry) => entry.group === 'treated');
  const control = entries.filter((entry) => entry.group === 'control');
  const monthDone = (group: readonly TimeWasterEntry[]) => lived(group, MONTH_DAYS, now).length;
  const enough =
    monthDone(treated) >= measure.minFansPerGroup && monthDone(control) >= measure.minFansPerGroup;
  const treatedFigures = figuresOf(treated, measure, now);
  const controlFigures = figuresOf(control, measure, now);
  const stop =
    enough &&
    treatedFigures.gone30 !== null &&
    controlFigures.gone30 !== null &&
    treatedFigures.gone30 - controlFigures.gone30 > measure.stopPoints;
  return { treated: treatedFigures, control: controlFigures, enough, stop };
}

function figuresOf(
  group: readonly TimeWasterEntry[],
  measure: TimeWasterMeasureSetting,
  now: Date,
): TimeWasterGroupFigures {
  const month = lived(group, MONTH_DAYS, now);
  const bought = group.flatMap((entry) =>
    entry.firstPurchaseAt === null
      ? []
      : [(entry.firstPurchaseAt.getTime() - entry.enteredAt.getTime()) / DAY_MS],
  );
  return {
    fans: group.length,
    firstPurchase7: firstPurchaseWithin(group, 7, now),
    firstPurchase14: firstPurchaseWithin(group, 14, now),
    firstPurchase30: firstPurchaseWithin(group, MONTH_DAYS, now),
    daysToFirstPurchase: median(bought),
    gone30: share(month, (entry) => gone(entry, measure.goneAfterDays)),
    revenuePerFan60: mean(lived(group, REVENUE_DAYS, now).map((entry) => entry.revenue60Minor)),
    aiCostPerFan30MicroUsd: mean(month.map((entry) => entry.aiCost30MicroUsd)),
  };
}

/** The fans of the group who have lived `days` since entering: a rate over the others would be a false one. */
function lived(group: readonly TimeWasterEntry[], days: number, now: Date): readonly TimeWasterEntry[] {
  return group.filter((entry) => now.getTime() - entry.enteredAt.getTime() >= days * DAY_MS);
}

function firstPurchaseWithin(group: readonly TimeWasterEntry[], days: number, now: Date): number | null {
  return share(
    lived(group, days, now),
    (entry) =>
      entry.firstPurchaseAt !== null &&
      entry.firstPurchaseAt.getTime() - entry.enteredAt.getTime() <= days * DAY_MS,
  );
}

/** Gone: no message from him in the last `goneAfterDays` of his month after entering. */
function gone(entry: TimeWasterEntry, goneAfterDays: number): boolean {
  const quietFrom = entry.enteredAt.getTime() + (MONTH_DAYS - goneAfterDays) * DAY_MS;
  return entry.lastMessageInMonthAt === null || entry.lastMessageInMonthAt.getTime() < quietFrom;
}

function share(group: readonly TimeWasterEntry[], test: (entry: TimeWasterEntry) => boolean): number | null {
  if (group.length === 0) return null;
  return Math.round((group.filter(test).length / group.length) * 1000) / 10;
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2 === 1 ? sorted[middle] : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
  return value === undefined ? null : Math.round(value * 10) / 10;
}
