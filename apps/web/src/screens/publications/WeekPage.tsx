import {
  PUBLICATION_NETWORKS,
  type Publication,
  type PublicationKind,
  type PublicationNetwork,
} from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { NetworkTile } from './NetworkTile';
import { reviewSearch } from './PublicationCard';
import { usePublicationsWeek } from './api';
import { KIND_NAME, NETWORK_NAME, daysOf, notWiredLine, placeOf, weekLine } from './model';

import { WeekNav } from '@/scheduling/WeekNav';
import '@/scheduling/scheduling.css';
import { clockAt, dayNumber, dayOf, mondayOf, readerZone, shortDay } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

/** A line of the week: one network and one type of content, in the screen's order. */
interface Line {
  readonly network: PublicationNetwork;
  readonly kind: PublicationKind;
}

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;

/** The lines of the week: each network and type that has something to say; a network not wired is said below, once. */
function linesOf(publications: readonly Publication[]): Line[] {
  return PUBLICATION_NETWORKS.flatMap((network) =>
    [...new Set(publications.filter((one) => one.network === network).map((one) => one.kind))].map(
      (kind) => ({ network, kind }),
    ),
  );
}

/** Where a publication stands, under its hour; red and amber only when it did not leave. */
const STATE_NAME: Readonly<Record<Publication['state'], string>> = {
  to_review: 'à relire',
  reviewed: 'relu',
  sent: 'parti',
  removed: 'retiré',
  skipped: 'pas parti',
  failed: 'en échec',
};

function Slot({ publication, zone }: { publication: Publication; zone: string }): JSX.Element {
  return (
    <Link
      to="/creatrices"
      search={reviewSearch(publication)}
      className="pb-slot"
      data-state={publication.state}
      title={`${placeOf(publication)}, ${publication.creatorName}${publication.reused ? ', déjà paru' : ''}`}
    >
      <span className="pb-slot__top">
        <span className="pb-slot__hour nv-num">{clockAt(publication.at, zone)}</span>
        <span className="pb-slot__state">{STATE_NAME[publication.state]}</span>
      </span>
      <span className="pb-slot__who">{publication.creatorName}</span>
      <span className="sr-only">{placeOf(publication)}</span>
    </Link>
  );
}

function LineLabel({ line }: { line: Line }): JSX.Element {
  return (
    <div className="pb-week__label">
      <NetworkTile network={line.network} kind={line.kind} />
      <span>
        {NETWORK_NAME[line.network]}
        <small>{KIND_NAME[line.kind]}</small>
      </span>
    </div>
  );
}

/**
 * Diffusion › Calendrier (« ok maquette », 23/12): the week in one card, a line per network on the computer, one day at
 * a time on the phone. Each publication says itself where it stands: no key, no counter of nothing.
 */
export function WeekPage({
  week,
  onWeek,
}: {
  /** Any day of the week shown; null: this week. */
  week: string | null;
  onWeek: (monday: string | null) => void;
}): JSX.Element {
  const zone = readerZone();
  const now = useNow();
  const today = dayOf(now, zone);
  const thisMonday = mondayOf(today);
  const monday = week === null ? thisMonday : mondayOf(week);
  const query = usePublicationsWeek(monday);
  const days = daysOf(monday);
  const [chosen, setChosen] = useState<string | null>(null);
  const shownDay = chosen !== null && days.includes(chosen) ? chosen : days.includes(today) ? today : monday;

  const nav = (
    <WeekNav
      monday={monday}
      thisMonday={thisMonday}
      onMonday={(next) => {
        onWeek(next === thisMonday ? null : next);
      }}
    />
  );
  if (query.isError) {
    return (
      <Failure
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }
  const counted = (query.data?.publications ?? []).filter((one) => one.state !== 'removed');
  const lines = linesOf(counted);
  const notWired = query.data === undefined ? null : notWiredLine(query.data.networks);
  const inCell = (line: Line, day: string): Publication[] =>
    counted.filter(
      (one) => one.network === line.network && one.kind === line.kind && dayOf(one.at, zone) === day,
    );
  return (
    <div className="pb-weekpage">
      <section className="nv-plate pb-week" aria-label="La semaine par réseau">
        <header className="pb-week__head">
          {nav}
          {counted.length === 0 ? null : <p className="nv-num">{weekLine(counted)}</p>}
        </header>
        {query.isPending ? (
          <Skeleton>
            <SkeletonCard lines={6} />
          </Skeleton>
        ) : counted.length === 0 ? (
          <Empty title="Rien de prévu cette semaine.">
            Le plan de la semaine se prépare le samedi à 18 h.
          </Empty>
        ) : (
          <>
            <div className="pb-week__days" role="group" aria-label="Jour">
              {days.map((day, index) => (
                <button
                  key={day}
                  type="button"
                  className="pb-week__day"
                  aria-pressed={day === shownDay}
                  data-today={day === today || undefined}
                  onClick={() => {
                    setChosen(day);
                  }}
                >
                  {WEEKDAYS[index]}
                  <b className="nv-num">{dayNumber(day)}</b>
                </button>
              ))}
            </div>
            <div className="pb-week__grid" role="table" aria-label={`Semaine du ${shortDay(monday)}`}>
              <div className="pb-week__row pb-week__row--head" role="row">
                <span role="columnheader" className="pb-week__corner">
                  Réseau
                </span>
                {days.map((day, index) => (
                  <span
                    key={day}
                    role="columnheader"
                    className="pb-week__h"
                    data-today={day === today || undefined}
                    data-shown={day === shownDay || undefined}
                  >
                    {WEEKDAYS[index]}
                    <b className="nv-num">{dayNumber(day)}</b>
                  </span>
                ))}
              </div>
              {lines.map((line) => (
                <div
                  key={`${line.network}:${line.kind}`}
                  className="pb-week__row"
                  role="row"
                  data-idle={inCell(line, shownDay).length === 0 || undefined}
                >
                  <span role="rowheader" className="pb-week__rh">
                    <LineLabel line={line} />
                  </span>
                  {days.map((day) => (
                    <span
                      key={day}
                      role="cell"
                      className="pb-week__cell"
                      data-today={day === today || undefined}
                      data-past={day < today || undefined}
                      data-shown={day === shownDay || undefined}
                    >
                      {inCell(line, day).map((one) => (
                        <Slot key={one.id} publication={one} zone={zone} />
                      ))}
                    </span>
                  ))}
                </div>
              ))}
            </div>
            {counted.some((one) => dayOf(one.at, zone) === shownDay) ? null : (
              <p className="pb-week__none">Rien ce jour-là.</p>
            )}
          </>
        )}
      </section>
      {notWired === null ? null : <p className="pb-quiet">{notWired}</p>}
    </div>
  );
}
