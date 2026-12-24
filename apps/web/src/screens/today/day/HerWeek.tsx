import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { leftWords, upcomingOf } from './week';

import { addDays, mondayOf } from '@/scheduling/time';
import { useAgenda, useWithPending } from '@/screens/agenda/api';
import { useCreatorDay } from '@/screens/agenda/day-api';
import { listMonday, weekDaysOf, weekProgress } from '@/screens/agenda/her-week-list';
import { useCreatorWeek } from '@/screens/agenda/week-api';
import { useContent } from '@/screens/content/api';
import { Icon } from '@/shell/Icon';
import { WaitText } from '@/shell/WaitLine';
import { Ring } from '@/shell/figures/figures';
import { Empty } from '@/shell/states';

import './her-day.css';

/**
 * « Ta semaine », in one ring: what she did of it, and what comes after today. The same count as Semaine's own ring;
 * today's lines are in « Pour toi ». On her Sunday, the week that comes, as Semaine shows it.
 */
export function HerWeek({ today }: { today: string }): JSX.Element | null {
  const monday = listMonday(today, today, false);
  const { agenda } = useWithPending(useAgenda(monday, addDays(monday, 6)).data);
  const week = useCreatorWeek(monday);
  const previous = useCreatorWeek(mondayOf(today)).data;
  const day = useCreatorDay().data;
  const requests = useContent().data?.requests ?? [];
  if (agenda === undefined || week.isPending) return null;
  const days = weekDaysOf({
    monday,
    today,
    agenda,
    week: week.data,
    previous,
    day,
    requests: requests.filter((one) => one.state === 'open' && one.dropId === null),
  });
  const { done, total } = weekProgress(days, monday);
  const upcoming = upcomingOf(days, today);
  return (
    <section className="nv-plate nv-plate--pad hrd-card" aria-labelledby="hrd-week">
      <h2 id="hrd-week" className="nv-h3">
        {monday > today ? 'Ta semaine qui vient' : 'Ta semaine'}
      </h2>
      {total === 0 ? (
        <Empty
          title="Rien de prévu cette semaine pour l’instant."
          action={
            <Link to="/semaine" className="nv-btn nv-btn--soft">
              Ouvrir ma semaine
            </Link>
          }
        />
      ) : (
        <>
          <Link to="/semaine" className="hrd-week">
            <Ring
              className="hrd-week__ring"
              share={done / total}
              label={`${String(done)} sur ${String(total)} cette semaine`}
              colour="var(--nv-money-creator)"
              full={done === total}
            >
              <b>{done}</b>
              <small className="nv-ring__sub">sur {total}</small>
            </Ring>
            <strong className="hrd-week__left">{leftWords(total - done)}</strong>
            <Icon name="next" className="wl-go" />
          </Link>
          {upcoming.length === 0 ? null : (
            <ul className="wl-list" aria-label="Ce qui vient">
              {upcoming.map((one) => (
                <li key={one.key}>
                  <Link to="/semaine" search={{ jour: one.day }} className="wl-row">
                    <WaitText title={one.title} detail={one.when} />
                    <Icon name="next" className="wl-go" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
