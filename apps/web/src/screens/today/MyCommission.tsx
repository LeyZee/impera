import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { commissionRead } from './commission';

import { useMyFigures, usePayPeriod } from '@/payroll/api';
import { changeText, changeWords } from '@/payroll/my-figures';
import type { MyReports } from '@/reports/MyReports';
import { useEstimatedCommission } from '@/reports/api';
import { amountText, periodLine, periodSums, withoutPayEffect } from '@/reports/model';
import { dayOf } from '@/scheduling/time';
import '@/screens/dashboard/agency/canal.css';
import { tiersOf } from '@/screens/pay/MyFigures';
import { Quay } from '@/shell/figures/quay/Quay';
import { Skeleton, SkeletonCard } from '@/shell/states';

/**
 * The one lit place of a chatter's Aujourd'hui: what the fortnight brings him so far, what waits for its validation
 * counted in. The figure opens Commissions. Not read: nothing here, Commissions says why.
 */
export function MyCommission({
  reports,
  zone,
  now,
  manager,
}: {
  reports: MyReports;
  zone: string;
  now: Date;
  /** A manager's list of reports is the team's, and no tier is his. */
  manager: boolean;
}): JSX.Element | null {
  const { period, list } = reports;
  const figures = useMyFigures();
  const statement = usePayPeriod(period);
  const waiting = (list?.reports ?? []).filter(
    (one) =>
      !manager &&
      one.period === period &&
      one.correctsId === null &&
      one.status === 'submitted' &&
      !withoutPayEffect(one),
  );
  const comingMinor = useEstimatedCommission(waiting);
  if (period === null || figures.isPending || statement.isPending)
    return reports.isError ? null : (
      <Skeleton label="Chargement de ta commission…">
        <SkeletonCard lines={3} />
      </Skeleton>
    );
  // Neither his figures nor his statement: no amount that would be made up.
  if (figures.data === undefined && statement.data === undefined && waiting.length === 0) return null;
  const starts = new Map((list?.shifts ?? []).map((shift) => [shift.id, shift.startsAt]));
  const read = commissionRead({
    period,
    today: dayOf(now, zone),
    statement: statement.data?.statements[0],
    figures: figures.data,
    waiting: waiting.map((one) => ({
      day: dayOf(starts.get(one.shiftId) ?? one.createdAt, zone),
      grossMinor: one.amount.amountMinor,
    })),
    comingMinor,
    declared: periodSums(waiting),
    tiers: manager ? [] : tiersOf(statement.data),
  });
  const format = (minor: number): string => amountText(minor, 'EUR');
  return (
    <section className="cnl-hero" aria-label="Ta commission">
      <Quay
        label={`Ta commission ${periodLine(period)} : ${format(read.totalMinor)}`}
        steps={read.steps}
        before={null}
        format={format}
        names={{ now: 'Depuis le début', before: '' }}
        axis={read.axis}
        span={{ slots: read.slots, goal: null, goalWord: null }}
        more={(index) => [
          ['Ce jour-là', format((read.steps[index]?.total ?? 0) - (read.steps[index - 1]?.total ?? 0))],
        ]}
      >
        <div className="cnl-hero__head">
          <div className="cnl-hero__figure">
            <span className="cnl-hero__label">Ta commission, {periodLine(period)}</span>
            <Link to="/commissions" className="cnl-hero__value td-commission">
              {format(read.totalMinor)}
            </Link>
            {read.totalMinor === 0 ? (
              <span className="cnl-hero__versus">Ta première vente allumera la ligne</span>
            ) : read.change === null ? null : (
              <span className="cnl-hero__versus">
                {read.change === 0 ? null : (
                  <b data-up={read.change > 0}>{changeText(read.change)}</b>
                )}{' '}
                {changeWords(read.change)}
              </span>
            )}
          </div>
          {read.facts.length === 0 ? null : (
            <div className="cnl-hero__facts">
              {read.facts.map((fact) => (
                <p key={fact}>{fact}</p>
              ))}
            </div>
          )}
        </div>
      </Quay>
    </section>
  );
}
