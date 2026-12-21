import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { useReviewSettings, useReviewWeeks, useWeekReview } from './api';
import { addDays, againstObjective, readyDay, weekLine } from './view';

import { euros } from '@/screens/dashboard/agency/view';
import { Chevron } from '@/screens/dashboard/parts';
import { Meter } from '@/shell/figures/figures';
import { WEEKLY_REVIEW_PATH } from '@/shell/nav';

/** Today in the reader's clock, `YYYY-MM-DD`. */
function today(): string {
  const now = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The week frozen last while the week after it runs: the one the card announces; null before, and once it is old. */
function announced(weeks: readonly string[] | undefined): string | null {
  const latest = weeks?.[0] ?? null;
  return latest !== null && today() < addDays(latest, 14) ? latest : null;
}

/**
 * « Ta semaine est prête » at the head of the Dashboard's Aperçu (ADR 0194 § 5, item 1; maquette v3.2, état
 * « entrée »): the week frozen last, while the week after it runs, its figure against the objective, opening « Ta
 * semaine ». Nothing before the first frozen week nor once the next one is due; the Dashboard's head is unchanged.
 */
export function WeekReadyCard(): JSX.Element | null {
  const weeks = useReviewWeeks();
  const review = useWeekReview(announced(weeks.data));
  if (review.data === undefined) return null;
  const data = review.data;
  const revenue = data.sales.state === 'read' ? data.sales.data.totals.current.revenueMinor : null;
  const objective = data.objective.state === 'read' ? data.objective.data.objectiveMinor : null;
  const against = revenue === null ? null : againstObjective(revenue, objective);
  return (
    <Link to={WEEKLY_REVIEW_PATH} className="nv-plate nv-plate--pad lsw-ready" aria-label="Ouvrir ma semaine">
      <span className="lsw-ready__body">
        <span className="lsw-ready__eyebrow">{readyDay(data.week)} · ta semaine est prête</span>
        {revenue === null ? null : <span className="lsw-ready__figure nv-num">{euros(revenue)}</span>}
        {objective === null ? null : <span className="lsw-ready__aim">sur {euros(objective)} visés</span>}
        {against === null ? null : <Meter percent={against.percent} colour="var(--nv-data-1)" mark={100} />}
      </span>
      <Chevron className="lsw-ready__chev" />
    </Link>
  );
}

/**
 * « Ta semaine » in one quiet line at the foot of the Aperçu, whenever the card above announces nothing, or its week
 * could not be read: the page is otherwise reached only from that card, while the hour that makes the first week is set on the page itself (audit des
 * dashboards, 21/12). The Dashboard's head stays unchanged (ADR 0194 § 5).
 */
export function WeekLine(): JSX.Element | null {
  const weeks = useReviewWeeks();
  const settings = useReviewSettings();
  const week = announced(weeks.data);
  const review = useWeekReview(week);
  if (weeks.isPending || settings.isPending || (week !== null && !review.isError)) return null;
  return (
    <section className="nv-plate ovw-team" aria-label="Ta semaine">
      <span className="ovw-team__title">Ta semaine</span>
      <span className="ovw-team__line">{weekLine(weeks.data, settings.data)}</span>
      <Link to={WEEKLY_REVIEW_PATH} className="ovw-more nv-tap" aria-label="Ouvrir ma semaine">
        Ouvrir
        <Chevron className="db-chev" />
      </Link>
    </section>
  );
}
