import type { AgencyInsights } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX, ReactNode } from 'react';

import { CountUp } from '../parts';

import { wholeEuros } from './Objectives';
import { gapOf, goalWord, periodWord, todayWord } from './hero';
import type { Pace, todayAndYesterday } from './owner';
import type { Unread } from './unread';

import { Meter } from '@/shell/figures/figures';

/**
 * The one lit place of the Dashboard (« Le canal », Charles 22/12): the period's revenue in ink, what it is against the
 * days compared and the objective beside it, and the running total under them, in `children`. The figure keeps its own
 * ground: the curve never crosses it.
 */
export function MonthHero({
  insights,
  pace,
  today,
  unread,
  children,
}: {
  insights: AgencyInsights;
  pace: Pace | null;
  today: ReturnType<typeof todayAndYesterday>;
  /** Sales the revenue does not count yet, the owner's to mend; null when all is counted or for anyone else. */
  unread: Unread | null;
  children: ReactNode;
}): JSX.Element {
  const gap = gapOf(insights);
  const now = todayWord(insights, today);
  return (
    <section className="nv-plate cnl-hero" aria-label="Le chiffre d’affaires de la période">
      <div className="cnl-hero__head">
        <div className="cnl-hero__figure">
          <span className="cnl-hero__label">Chiffre d’affaires, {periodWord(insights)}</span>
          <CountUp
            className="cnl-hero__value"
            value={insights.totals.current.revenueMinor}
            format={wholeEuros}
          />
          {unread === null ? null : (
            <Link to="/reglages/ventes" className="cnl-hero__unread" data-tone={unread.tone}>
              <span className={`nv-dot nv-tone--${unread.tone}`} aria-hidden="true" />
              <span>{unread.text}</span>
            </Link>
          )}
        </div>
        <div className="cnl-hero__facts">
          {gap === null ? null : (
            <p>
              <b>{gap.amount}</b> {gap.against}
            </p>
          )}
          {pace === null ? null : (
            <p className="cnl-hero__goal">
              <Meter
                percent={pace.fill}
                {...(pace.mark === null ? {} : { mark: pace.mark })}
                label={pace.word}
              />
              <span className="nv-num">{goalWord(pace)}</span>
            </p>
          )}
          {now === null ? null : (
            <p className="cnl-hero__today">
              {now.today} aujourd’hui{now.yesterday === null ? '' : `, ${now.yesterday} hier`}
            </p>
          )}
        </div>
      </div>
      {children}
      {insights.dollarsLeftOut ? (
        <p className="cnl-hero__note" role="note">
          Des ventes en dollars sont laissées de côté : aucun taux de change n’est encore connu (Équipe ›
          Paie).
        </p>
      ) : null}
    </section>
  );
}

/** A phone gives today its own row, under the hero, where the thumb already is. */
export function TodayRow({
  insights,
  today,
}: {
  insights: AgencyInsights;
  today: ReturnType<typeof todayAndYesterday>;
}): JSX.Element | null {
  const now = todayWord(insights, today);
  if (now === null) return null;
  return (
    <p className="nv-plate cnl-today">
      <span className="cnl-today__name">Aujourd’hui</span>
      <span className="nv-num">
        <b>{now.today}</b>
        {now.yesterday === null ? '' : `, hier ${now.yesterday}`}
      </span>
    </p>
  );
}
