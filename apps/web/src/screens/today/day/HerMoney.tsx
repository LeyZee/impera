import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { greeting, herMonth } from './money';
import './her-day.css';

import { addDays, dayOf, minuteOf, readerZone } from '@/scheduling/time';
import '@/screens/dashboard/agency/canal.css';
import { useCreatorEarnings } from '@/screens/sales/api';
import { SALES_ZONE } from '@/screens/sales/earnings-view';
import { amountOf } from '@/screens/sales/view';
import { Quay } from '@/shell/figures/quay/Quay';
import { Skeleton, SkeletonCard } from '@/shell/states';

/**
 * The one lit place of her Aujourd'hui (« Le canal », maquette validée par Charles le 22/12): what the month's sales leave
 * her, in ink, over their running total in neon. Her part alone, as Chiffres reads it, which the figure opens. Not read: nothing
 * here, Chiffres says why.
 */
export function HerMoney({
  name,
  now,
  plain = false,
}: {
  name: string;
  now: Date;
  /** Her phone's page greets her in its title and keeps the day's facts for Gains: the month's figure alone. */
  plain?: boolean;
}): JSX.Element | null {
  const today = dayOf(now, SALES_ZONE);
  const month = useCreatorEarnings('month', null);
  const previous = useCreatorEarnings('month', addDays(`${today.slice(0, 7)}-01`, -1));
  if (month.data === undefined)
    return month.isError || month.fetchStatus === 'paused' ? null : (
      <Skeleton label="Chargement de tes ventes…">
        <SkeletonCard lines={3} />
      </Skeleton>
    );
  const read = herMonth(month.data, previous.data ?? null, today);
  const format = (minor: number): string => amountOf(minor, read.currency);
  return (
    <section className="cnl-hero" aria-label="Ce que tes ventes te laissent">
      <Quay
        label={`Ta part cumulée en ${read.names.now} : ${format(read.steps.at(-1)?.total ?? 0)}`}
        steps={read.steps}
        before={read.before}
        format={format}
        names={read.names}
        axis={read.axis}
        phone={plain ? 'slim' : 'bleed'}
        span={{ slots: read.slots, goal: null, goalWord: null }}
        more={(index) => [
          ['Ce jour-là', format((read.steps[index]?.total ?? 0) - (read.steps[index - 1]?.total ?? 0))],
        ]}
      >
        <div className="cnl-hero__head">
          <div className="cnl-hero__figure">
            <span className="cnl-hero__label">
              {plain ? null : `${greeting(name, Math.floor(minuteOf(now, readerZone()) / 60))}. `}Ta part de{' '}
              {read.names.now}
            </span>
            <Link to="/chiffres" className="cnl-hero__value hrd-value">
              {read.total}
            </Link>
            {plain && read.beside !== null ? <span className="cnl-hero__versus">{read.beside}</span> : null}
            {read.unsold ? (
              <span className="cnl-hero__versus">Ta première vente du mois allumera la ligne</span>
            ) : read.against === null || (plain && read.before === null) ? null : (
              <span className="cnl-hero__versus">
                {read.against.gap === null ? null : <b data-up={read.against.up}>{read.against.gap}</b>}{' '}
                {read.against.text}
              </span>
            )}
          </div>
          {plain || read.facts.length === 0 ? null : (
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
