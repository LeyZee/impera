import {
  payPeriodLastDay,
  type CommissionStatement,
  type MyFigures,
  type PayPeriod,
} from '@impera/contracts';

import { besidesLine, tierProgress } from '@/payroll/model';
import { figuresCurrency, fortnightChange, netIn } from '@/payroll/my-figures';
import { amountText, type PeriodSum } from '@/reports/model';
import { addDays, daysFrom } from '@/scheduling/time';
import { shortDate } from '@/screens/dashboard/agency/period';
import type { QuayStep } from '@/shell/figures/quay/Quay';

/*
 * A chatter's commission of the fortnight, as his Aujourd'hui lights it (« Ok maquette », 23/12): what his statement
 * holds and what his reports still waiting would bring, both counted by the server. The curve places them on the days
 * they were sold; it never counts an amount of its own. Pure.
 */

/** A report the agency has not read yet: the day of its shift and the gross he declared. */
export interface WaitingReport {
  readonly day: string;
  readonly grossMinor: number;
}

export interface CommissionRead {
  readonly totalMinor: number;
  readonly steps: readonly QuayStep[];
  /** Days in the fortnight. */
  readonly slots: number;
  readonly axis: readonly string[];
  /** Against the fortnight before at the same day, in hundredths; null when half of this one still waits. */
  readonly change: number | null;
  /** What the figure is and what goes with it, a line each, the first thing to know first. */
  readonly facts: readonly string[];
}

/** One amount shared over the days in proportion of what each sold; on the last day when no day says it. */
function placed(
  amount: number,
  sold: ReadonlyMap<string, number>,
  days: readonly string[],
): readonly number[] {
  const whole = days.reduce((sum, day) => sum + (sold.get(day) ?? 0), 0);
  let run = 0;
  return days.map((day, index) => {
    run += sold.get(day) ?? 0;
    return index === days.length - 1 ? amount : whole <= 0 ? 0 : Math.round((amount * run) / whole);
  });
}

export function commissionRead({
  period,
  today,
  statement,
  figures,
  waiting,
  comingMinor,
  declared,
  tiers,
}: {
  period: PayPeriod;
  today: string;
  statement: CommissionStatement | undefined;
  figures: MyFigures | undefined;
  waiting: readonly WaitingReport[];
  /** What the reports waiting would bring; null when the server cannot say. */
  comingMinor: number | null;
  /** The gross of those reports, said when their commission is not known. */
  declared: readonly PeriodSum[];
  tiers: Parameters<typeof tierProgress>[1];
}): CommissionRead {
  const last = payPeriodLastDay(period);
  const slots = daysFrom(period, last) + 1;
  const reached = Math.min(slots, Math.max(1, daysFrom(period, today) + 1));
  const days = Array.from({ length: reached }, (_, index) => addDays(period, index));
  const inPeriod = (day: string): string => days.find((one) => one >= day) ?? days.at(-1) ?? period;

  const earned = (statement?.lines ?? []).reduce((sum, line) => sum + line.commissionMinor, 0);
  const coming = waiting.length === 0 ? 0 : (comingMinor ?? 0);
  const currency = figures === undefined ? 'EUR' : figuresCurrency(figures);
  const sold = new Map((figures?.days ?? []).map((day) => [day.day, netIn(day.nets, currency)]));
  const said = new Map<string, number>();
  for (const one of waiting) {
    const day = inPeriod(one.day);
    said.set(day, (said.get(day) ?? 0) + one.grossMinor);
  }
  const earnedBy = placed(earned, sold, days);
  const comingBy = placed(coming, said, days);

  const beside = statement === undefined ? null : besidesLine(statement);
  const { next } = tierProgress(statement?.netMinor ?? 0, tiers);
  const total = earned + coming;
  return {
    totalMinor: total,
    steps: days.map((day, index) => ({
      key: day,
      title: shortDate(day),
      total: (earnedBy[index] ?? 0) + (comingBy[index] ?? 0),
    })),
    slots,
    axis: [shortDate(period), shortDate(last)],
    change: figures === undefined || waiting.length > 0 ? null : fortnightChange(figures, currency),
    facts: [
      ...(total === 0 ? [] : ['Estimée, avant validation']),
      ...(waiting.length > 0 && comingMinor === null
        ? [
            `${declared.map((sum) => amountText(sum.waitingMinor, sum.currency)).join(' et ')} de ventes déclarées à valider en plus`,
          ]
        : []),
      ...(beside === null ? [] : [`En plus : ${beside}`]),
      ...(next === null || statement === undefined
        ? []
        : [
            `Palier ${next.label} : encore ${amountText(next.thresholdMinor - statement.netMinor, 'EUR')} de net`,
          ]),
    ],
  };
}
