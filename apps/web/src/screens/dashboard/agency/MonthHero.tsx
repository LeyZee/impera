import type { AgencyInsights } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { CountUp } from '../parts';

import { wholeEuros } from './Objectives';
import { heroSpan, passedWord, todayWord, versusOf } from './hero';
import type { Pace, todayAndYesterday } from './owner';
import { quayMoney } from './quay-money';
import type { Unread } from './unread';

import { Quay, type QuayCity } from '@/shell/figures/quay/Quay';

/**
 * The one lit place of the Dashboard (« Le canal », Charles 23/12), the page's whole width: the period's revenue in ink
 * and how it stands against the one before, over its running total in neon and the water that gives it back. The curve
 * stops at now; the objective hangs at the period's end.
 */
export function MonthHero({
  insights,
  pace,
  today,
  unread,
  lyah,
}: {
  insights: AgencyInsights;
  pace: Pace | null;
  today: ReturnType<typeof todayAndYesterday>;
  /** Sales the revenue does not count yet, the owner's to mend; null when all is counted or for anyone else. */
  unread: Unread | null;
  /** Her window on the quay; null for whoever does not follow her. */
  lyah: QuayCity['lyah'];
}): JSX.Element {
  const money = quayMoney(insights, new Date());
  const span = heroSpan(insights, money, pace);
  const versus = versusOf(insights);
  const now = todayWord(insights, today);
  const yesterday = now?.yesterday ?? null;
  const passed = passedWord(money, pace);
  return (
    <section className="cnl-hero" aria-label="Le chiffre d’affaires de la période">
      <Quay
        {...money}
        axis={span.axis}
        city={{ slots: span.slots, goal: span.goal, goalWord: span.goalWord, lyah }}
        format={wholeEuros}
        phone="bleed"
        more={(index) => [
          [
            insights.from === insights.to ? 'Cette heure-là' : 'Ce jour-là',
            wholeEuros((money.steps[index]?.total ?? 0) - (money.steps[index - 1]?.total ?? 0)),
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
            {versus === null ? null : (
              <span className="cnl-hero__versus">
                {versus.change === null ? null : (
                  <b className="nv-num" data-up={versus.up}>
                    {versus.change}
                  </b>
                )}{' '}
                {versus.text}
              </span>
            )}
            {unread === null ? null : (
              <Link to="/reglages/ventes" className="cnl-hero__unread" data-tone={unread.tone}>
                <span className={`nv-dot nv-tone--${unread.tone}`} aria-hidden="true" />
                <span>{unread.text}</span>
              </Link>
            )}
          </div>
          <div className="cnl-hero__facts nv-num">
            {passed === null ? null : (
              <span>
                <b>{passed}</b>
              </span>
            )}
            {now === null ? null : (
              <span>
                <b>{now.today}</b> aujourd’hui
              </span>
            )}
            {yesterday === null || passed !== null ? null : (
              <span>
                <b>{yesterday}</b> hier
              </span>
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
