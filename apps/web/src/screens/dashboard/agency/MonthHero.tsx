import type { AgencyInsights } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { CountUp } from '../parts';

import { wholeEuros } from './Objectives';
import { goalWord, todayWord } from './hero';
import type { Pace, todayAndYesterday } from './owner';
import { againstWords, quayMoney } from './quay-money';
import type { Unread } from './unread';
import { euros } from './view';

import { Meter } from '@/shell/figures/figures';
import { Quay } from '@/shell/figures/quay/Quay';

/**
 * The one lit place of the Dashboard (« Le canal », Charles 22/12): the period's revenue in ink, what it is against the
 * days compared and the objective beside it, over its running total in neon. The figure keeps its own ground: the curve
 * never crosses it.
 */
export function MonthHero({
  insights,
  pace,
  today,
  unread,
}: {
  insights: AgencyInsights;
  pace: Pace | null;
  today: ReturnType<typeof todayAndYesterday>;
  /** Sales the revenue does not count yet, the owner's to mend; null when all is counted or for anyone else. */
  unread: Unread | null;
}): JSX.Element {
  const money = quayMoney(insights, new Date());
  const against = againstWords(insights);
  const now = todayWord(insights, today);
  return (
    <section className="cnl-hero" aria-label="Le chiffre d’affaires de la période">
      <Quay
        {...money}
        format={euros}
        phone="bleed"
        more={(index) => [
          [
            insights.from === insights.to ? 'Cette heure-là' : 'Ce jour-là',
            euros((money.steps[index]?.total ?? 0) - (money.steps[index - 1]?.total ?? 0)),
          ],
        ]}
      >
        <div className="cnl-hero__head">
          <div className="cnl-hero__figure">
            <span className="cnl-hero__label">Chiffre d’affaires, {money.names.now}</span>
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
            {against === null ? null : <p>{against}</p>}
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
      </Quay>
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
