import type { PayPeriod, ShiftReport, ShiftReportList, ShiftReportStatus } from '@impera/contracts';
import type { JSX } from 'react';

import { useReports, useSchedulingSettings } from './api';
import {
  amountText,
  ESTIMATE_LEAVES,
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
import './reports.css';

import { swapShiftLine } from '@/scheduling/model';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Fold } from '@/shell/Fold';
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
 * The reports left to do, a report to make or one sent back, the oldest first; the shift under
 * the eyes is said apart. Aujourd'hui lists them in « À toi » with the rest of what waits (D-03).
 */
export const reportToDos = (
  list: ShiftReportList,
  heroShiftId: string | null,
  now?: Date,
): ReturnType<typeof toDoOf> => toDoOf(list, now).filter((one) => one.shift.id !== heroShiftId);

/** « 2 validés · 1 en attente »: how the reports of the fortnight stand, on the fold's one line. */
function standingWords(made: readonly ShiftReport[]): string {
  const paying = made.filter((one) => !withoutPayEffect(one));
  const count = (status: ShiftReportStatus): number => paying.filter((one) => one.status === status).length;
  const validated = count('validated');
  const waiting = count('submitted');
  const sentBack = count('rejected');
  // His fortnight switched to the sales read after he reported: his reports stay, without effect (ADR 0084 § 3).
  const without = made.length - paying.length;
  return [
    validated === 0 ? null : `${String(validated)} validé${validated > 1 ? 's' : ''}`,
    waiting === 0 ? null : `${String(waiting)} en attente`,
    sentBack === 0 ? null : `${String(sentBack)} renvoyé${sentBack > 1 ? 's' : ''}`,
    without === 0 ? null : `${String(without)} sans effet sur la paie`,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

/**
 * Aujourd'hui's « Mes rapports » (EQ-03), folded under the rest: the gross he declared this fortnight and each of its
 * reports. What they bring him is the page's first figure, what is left to do is in « À toi »: neither is said twice.
 */
export function MyReportsFold({
  reports,
  zone = readerZone(),
  onOpen,
}: {
  reports: MyReports;
  /** The clock the shifts are read on: the member's own when the screen knows it (recette EXT-10). */
  zone?: string;
  onOpen: (shiftId: string) => void;
}): JSX.Element | null {
  const { list, period } = reports;
  const now = useNow();
  if (reports.isError)
    return (
      <Failure inline onRetry={reports.refetch}>
        Tes rapports ne se chargent pas.
      </Failure>
    );
  if (list === undefined || period === null) return null;
  const ofPeriod = list.reports.filter((one) => one.period === period);
  const lines = linesOf(list).filter((line) => line.report !== null && line.report.period === period);
  if (lines.length === 0) return null;
  const accounts = new Map(list.accounts.map((account) => [account.id, account]));
  const sums = periodSums(ofPeriod);
  return (
    <div className="nv-plate rp-fold">
      <Fold
        title={`Mes rapports, ${periodLine(period)}`}
        sum={standingWords(ofPeriod.filter((one) => one.correctsId === null))}
      >
        {sums.length === 0 ? (
          <p className="rp-mine__empty">
            Cette quinzaine, ta paie suit les ventes relevées&nbsp;: tes rapports restent, sans effet sur la
            paie.
          </p>
        ) : (
          <div className="rp-figures">
            {sums.map((sum) => (
              <div key={sum.currency} className="rp-figures__row">
                {/* No report validated yet in this currency: no « Validé 0,00 $US » that reads as one at zero. */}
                {sum.validated === 0 && sum.waiting + sum.sentBack > 0 ? null : (
                  <Figure label="Brut validé" value={amountText(sum.validatedMinor, sum.currency)} />
                )}
                {sum.waiting === 0 ? null : (
                  <Figure label="Brut en attente" value={amountText(sum.waitingMinor, sum.currency)} />
                )}
                {sum.sentBack === 0 ? null : (
                  <Figure label="Renvoyé" value={amountText(sum.sentBackMinor, sum.currency)} warn />
                )}
              </div>
            ))}
            {/* The gross he declared, as the platform shows it: not what he earns (recette 05/11, CHAT-20). */}
            <p className="rp-figures__note">
              Le brut que tu déclares, tel que la plateforme l’affiche. Ta commission est estimée dessus,{' '}
              {ESTIMATE_LEAVES}.
            </p>
          </div>
        )}
        <ul className="rp-lines">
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
      </Fold>
    </div>
  );
}

function Figure({
  label,
  value,
  warn = false,
}: {
  label: string;
  value: string;
  warn?: boolean;
}): JSX.Element {
  return (
    <div className="rp-figures__one">
      <span className="rp-figures__label">{label}</span>
      <span className={`rp-figures__value nv-num${warn ? ' rp-figures__value--warn' : ''}`}>{value}</span>
    </div>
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
