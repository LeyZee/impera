import {
  PUBLICATION_NETWORKS,
  type Publication,
  type PublicationKind,
  type PublicationNetwork,
  type PublicationsWeek,
} from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { NetworkTile } from './NetworkTile';
import { reviewSearch } from './PublicationRow';
import { usePublicationsWeek } from './api';
import { KIND_NAME, NETWORK_NAME, daysOf, placeOf } from './model';

import { WeekNav } from '@/scheduling/WeekNav';
import '@/scheduling/scheduling.css';
import { clockAt, dayNumber, dayOf, mondayOf, readerZone, shortDay } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

/** A line of the week: one network and one type of content, in the screen's order. */
interface Line {
  readonly network: PublicationNetwork;
  readonly kind: PublicationKind | null;
}

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'] as const;

/** The lines of the week: each (network, type) that has publications, then each network not wired yet, dimmed. */
function linesOf(week: PublicationsWeek): Line[] {
  const lines: Line[] = [];
  const wiredOf = (network: PublicationNetwork): boolean =>
    week.networks.find((one) => one.network === network)?.wired ?? false;
  // Networks wired first, the ones not wired yet at the foot (Design, 04/12).
  const order = [
    ...PUBLICATION_NETWORKS.filter((network) => wiredOf(network)),
    ...PUBLICATION_NETWORKS.filter((network) => !wiredOf(network)),
  ];
  for (const network of order) {
    const kinds = [
      ...new Set(week.publications.filter((one) => one.network === network).map((one) => one.kind)),
    ];
    for (const kind of kinds) lines.push({ network, kind });
    if (kinds.length === 0 && !wiredOf(network)) lines.push({ network, kind: null });
  }
  return lines;
}

/** The dot of a slot: ring to read, full when read, red when it failed. */
const DOT: Readonly<Record<Publication['state'], string>> = {
  to_review: 'todo',
  reviewed: 'ok',
  sent: 'ok',
  removed: 'gone',
  skipped: 'warn',
  failed: 'bad',
};

const STATE_NAME: Readonly<Record<Publication['state'], string>> = {
  to_review: 'à relire',
  reviewed: 'relu',
  sent: 'parti',
  removed: 'retiré',
  skipped: 'rien n’est parti',
  failed: 'en échec',
};

function Slot({ publication, zone }: { publication: Publication; zone: string }): JSX.Element {
  return (
    <Link
      to="/creatrices"
      search={reviewSearch(publication)}
      className="pb-slot"
      data-network={publication.network}
      data-state={publication.state}
      title={`${placeOf(publication)} · ${publication.creatorName} · ${STATE_NAME[publication.state]}`}
    >
      <span className="nv-num">{clockAt(publication.at, zone)}</span>
      <span className="pb-slot__who">{publication.creatorName}</span>
      {publication.reused ? <span aria-label="repris">↺</span> : null}
      <span className="pb-slot__dot" data-dot={DOT[publication.state]} aria-hidden="true" />
      <span className="sr-only">{`${placeOf(publication)}, ${STATE_NAME[publication.state]}`}</span>
    </Link>
  );
}

function LineLabel({ line }: { line: Line }): JSX.Element {
  return (
    <div className="pb-week__label">
      <NetworkTile network={line.network} kind={line.kind ?? 'post'} />
      <span>
        {NETWORK_NAME[line.network]}
        <small>{line.kind === null ? 'pas encore relié' : KIND_NAME[line.kind]}</small>
      </span>
    </div>
  );
}

/**
 * Publications › Semaine (maquette validée le 03/12, ADR 0181): the week by network on the computer, one day at a time
 * on the phone. A network not wired yet keeps its line, dimmed and said, never an empty grid of its own.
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
  if (query.isPending) {
    return (
      <div className="pb-weekpage">
        {nav}
        <Skeleton>
          <SkeletonCard lines={6} />
        </Skeleton>
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="pb-weekpage">
        {nav}
        <Failure
          onRetry={() => {
            void query.refetch();
          }}
        />
      </div>
    );
  }
  const data = query.data;
  const lines = linesOf(data);
  const counted = data.publications.filter((one) => one.state !== 'removed');
  const inCell = (line: Line, day: string): Publication[] =>
    counted.filter(
      (one) => one.network === line.network && one.kind === line.kind && dayOf(one.at, zone) === day,
    );
  return (
    <div className="pb-weekpage">
      {nav}
      <section className="nv-plate pb-panel pb-week" aria-label="La semaine par réseau">
        <div className="pb-week__sum">
          <div>
            <b className="nv-num">{counted.length}</b>
            publications prévues
          </div>
          <div>
            <b className="nv-num">{counted.filter((one) => one.state === 'to_review').length}</b>à relire
          </div>
          <div>
            <b className="nv-num">{counted.filter((one) => one.state === 'sent').length}</b>parties
          </div>
          <div>
            <b className="nv-num">{counted.filter((one) => one.reused).length}</b>reprises ↺
          </div>
        </div>
        <ul className="pb-week__legend" aria-label="Légende">
          <li>
            <span className="pb-slot__dot" data-dot="todo" aria-hidden="true" />à relire
          </li>
          <li>
            <span className="pb-slot__dot" data-dot="ok" aria-hidden="true" />
            relu ou parti
          </li>
          <li>
            <span className="pb-slot__dot" data-dot="warn" aria-hidden="true" />
            rien n’est parti
          </li>
          <li>
            <span className="pb-slot__dot" data-dot="bad" aria-hidden="true" />
            en échec
          </li>
        </ul>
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
              key={`${line.network}:${line.kind ?? 'off'}`}
              className="pb-week__row"
              role="row"
              data-off={line.kind === null || undefined}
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
                  {line.kind === null
                    ? null
                    : inCell(line, day).map((one) => <Slot key={one.id} publication={one} zone={zone} />)}
                </span>
              ))}
            </div>
          ))}
        </div>
        {counted.length === 0 ? (
          <Empty title="Rien de prévu cette semaine.">
            Le plan de la semaine se prépare le samedi à 18 h.
          </Empty>
        ) : null}
      </section>
    </div>
  );
}
