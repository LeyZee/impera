import type { PayPeriod, ShiftReportList, ShiftReportStatus } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { useReports, useSchedulingSettings } from './api';
import {
  amountText,
  GAP_TO_EXPLAIN,
  gapWaits,
  linesOf,
  memberStatusOf,
  mergeLists,
  periodAt,
  periodLine,
  periodSums,
  previousPeriod,
  toDoOf,
  toneOf,
  withoutPayEffect,
  type ShiftLine,
} from './model';

import { swapShiftLine } from '@/scheduling/model';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Panel } from '@/shell/layout';
import { Failure } from '@/shell/states';

/** What the member's reports read: the period running in the agency's zone, and the one before for a late report. */
export interface MyReports {
  readonly period: PayPeriod | null;
  readonly list: ShiftReportList | undefined;
  readonly isError: boolean;
  readonly refetch: () => void;
}

export function useMyReports(now: Date): MyReports {
  const settings = useSchedulingSettings();
  const period = settings.data === undefined ? null : periodAt(now, settings.data.timeZone);
  const current = useReports(period ?? null, period !== null);
  const before = useReports(period === null ? null : previousPeriod(period), period !== null);
  const list =
    current.data === undefined || before.data === undefined
      ? undefined
      : mergeLists([current.data, before.data]);
  return {
    period,
    list,
    isError: settings.isError || current.isError || before.isError,
    refetch: () => {
      void settings.refetch();
      void current.refetch();
      void before.refetch();
    },
  };
}

/**
 * The reports left to do, a report to make or one sent back, the oldest first; the hero's own shift is left to the
 * hero's button. Aujourd'hui lists them in « À faire » with the rest of what waits (D-03).
 */
export const reportToDos = (
  list: ShiftReportList,
  heroShiftId: string | null,
  now?: Date,
): ReturnType<typeof toDoOf> => toDoOf(list, now).filter((one) => one.shift.id !== heroShiftId);

/**
 * Aujourd'hui's « Mes rapports » (EQ-03): the period's figures and, folded, each report of it. What is left to do is
 * in « À faire » above it (D-03).
 */
export function MyReportsCard({
  reports,
  heroShiftId,
  zone = readerZone(),
  onOpen,
}: {
  reports: MyReports;
  heroShiftId: string | null;
  /** The clock the shifts are read on: the member's own when the screen knows it (recette EXT-10). */
  zone?: string;
  onOpen: (shiftId: string) => void;
}): JSX.Element | null {
  const { list, period } = reports;
  const now = useNow();
  if (reports.isError) {
    return (
      <Panel className="rp-mine nv-enter" eyebrow="Mes rapports">
        <div className="rp-sec">
          <Failure inline onRetry={reports.refetch} />
        </div>
      </Panel>
    );
  }
  if (list === undefined || period === null) {
    return (
      <Panel className="rp-mine">
        <div className="sc-skeleton sc-skeleton--short" aria-hidden="true">
          <i />
          <i />
        </div>
      </Panel>
    );
  }
  const accounts = new Map(list.accounts.map((account) => [account.id, account]));
  const ofPeriod = list.reports.filter((one) => one.period === period);
  const sums = periodSums(ofPeriod);
  const lines = linesOf(list).filter((line) => line.report !== null && line.report.period === period);
  // What is left to do lives in Aujourd'hui's « À faire »: an empty period says nothing more while a report waits there.
  if (lines.length === 0 && sums.length === 0 && reportToDos(list, heroShiftId).length > 0) return null;
  // The folded list is shift by shift: its summary counts the reports, a correction waiting is said on its line.
  const made = ofPeriod.filter((one) => one.correctsId === null);
  const paying = made.filter((one) => !withoutPayEffect(one));
  const count = (status: ShiftReportStatus): number => paying.filter((one) => one.status === status).length;
  const validated = count('validated');
  const waiting = count('submitted');
  const sentBack = count('rejected');
  // His fortnight switched to the sales read after he reported: his reports stay, without effect (ADR 0084 § 3).
  const without = made.length - paying.length;

  return (
    <Panel className="rp-mine nv-enter" eyebrow={`Mes rapports · quinzaine ${periodLine(period)}`}>
      <div className="rp-sec">
        {sums.length === 0 && without > 0 ? (
          <p className="rp-mine__empty">
            Cette quinzaine, ta paie suit les ventes relevées&nbsp;: tes rapports restent, sans effet sur la
            paie.
          </p>
        ) : sums.length === 0 ? (
          <p className="rp-mine__empty">
            Pas encore de rapport cette quinzaine. Il se fait d’ici, à la fin de chaque shift.
          </p>
        ) : (
          <div className="rp-figures">
            {sums.map((sum) => (
              <div key={sum.currency} className="rp-figures__row">
                {/* No report validated yet in this currency: no « Validé 0,00 $US » that reads as one at zero. */}
                {sum.validated === 0 && sum.waiting + sum.sentBack > 0 ? null : (
                  <div className="rp-figures__one">
                    {/* The gross he declared, as the platform shows it: not what he earns (recette 05/11, CHAT-20). */}
                    <span className="rp-figures__label">Brut validé</span>
                    <span className="rp-figures__value nv-num">
                      {amountText(sum.validatedMinor, sum.currency)}
                    </span>
                  </div>
                )}
                {sum.waiting === 0 ? null : (
                  <div className="rp-figures__one">
                    <span className="rp-figures__label">Brut en attente</span>
                    <span className="rp-figures__value rp-figures__value--quiet nv-num">
                      {amountText(sum.waitingMinor, sum.currency)}
                    </span>
                  </div>
                )}
                {sum.sentBack === 0 ? null : (
                  <div className="rp-figures__one">
                    <span className="rp-figures__label">Renvoyé</span>
                    <span className="rp-figures__value rp-figures__value--warn nv-num">
                      {amountText(sum.sentBackMinor, sum.currency)}
                    </span>
                  </div>
                )}
              </div>
            ))}
            {/* Two amounts beside « Ma quinzaine »'s net: which is which, in one line (recette finale 12/12, RF-41). */}
            <p className="rp-figures__note">
              Le brut que tu déclares, tel que la plateforme l’affiche. Ta commission se calcule sur le net,
              dans Ma quinzaine.
            </p>
          </div>
        )}

        {sums.length === 0 && without === 0 ? null : (
          // His commission is computed by the pay, from the net: Commissions says it, never an estimate here.
          <Link to="/commissions" className="rp-mine__pay nv-hit">
            Ta commission est dans Commissions
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m6 3.5 4.5 4.5-4.5 4.5" />
            </svg>
          </Link>
        )}

        {lines.length === 0 ? null : (
          <details className="nv-disclosure rp-mine__all">
            <summary>
              <span className="nv-disclosure__title">Tous mes rapports</span>
              <span className="nv-disclosure__sum">
                {[
                  validated === 0 ? null : `${String(validated)} validé${validated > 1 ? 's' : ''}`,
                  waiting === 0 ? null : `${String(waiting)} en attente`,
                  sentBack === 0 ? null : `${String(sentBack)} renvoyé${sentBack > 1 ? 's' : ''}`,
                  without === 0 ? null : `${String(without)} sans effet sur la paie`,
                ]
                  .filter((part) => part !== null)
                  .join(' · ')}
              </span>
            </summary>
            <ul className="nv-disclosure__body rp-lines">
              {lines.map((line) => (
                <MyLine
                  key={line.shift.id}
                  line={line}
                  creatorName={accounts.get(line.shift.platformAccountId)?.creatorName}
                  zone={zone}
                  now={now}
                  onOpen={onOpen}
                />
              ))}
            </ul>
          </details>
        )}
      </div>
    </Panel>
  );
}

function MyLine({
  line,
  creatorName,
  zone,
  now,
  onOpen,
}: {
  line: ShiftLine;
  creatorName: string | undefined;
  zone: string;
  now: Date;
  onOpen: (shiftId: string) => void;
}): JSX.Element | null {
  const { report } = line;
  if (report === null) return null;
  const pending = !withoutPayEffect(report) && line.corrections.some((one) => one.status !== 'validated');
  const explain = gapWaits(report, now);
  return (
    <li>
      <button
        type="button"
        className="rp-line nv-tap"
        onClick={() => {
          onOpen(line.shift.id);
        }}
      >
        <span className="rp-line__when nv-num">
          {swapShiftLine(line.shift.startsAt, line.shift.endsAt, creatorName, zone)}
        </span>
        <span className="rp-line__amount nv-num">
          {amountText(
            report.status === 'validated' ? line.validatedMinor : report.amount.amountMinor,
            report.amount.currency,
          )}
        </span>
        <span className={`rp-chip rp-chip--${explain ? 'warn' : toneOf(report)}`}>
          {explain ? GAP_TO_EXPLAIN : memberStatusOf(report)}
          {pending ? ' · correction en attente' : ''}
        </span>
      </button>
    </li>
  );
}
