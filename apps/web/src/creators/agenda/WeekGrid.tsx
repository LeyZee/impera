import { DROP_CATEGORY_LABELS } from '@impera/contracts';
import type { JSX } from 'react';

import type { WeekDay, WeekEntry } from './week-entries';
import './week-grid.css';

import { weekdayWord } from '@/creators/progress/model';
import { STANDING_LABELS } from '@/creators/requests/model';
import { dayNumber, longDay } from '@/scheduling/time';
import { Icon } from '@/shell/Icon';
import { STOCK_ICONS } from '@/stock/model';

/** Her seven days, each with what falls on it; a tap on one says the rest of it. On a phone, one day per line. */
export function WeekGrid({
  days,
  today,
  onOpen,
}: {
  days: readonly WeekDay[];
  today: string;
  onOpen: (entry: WeekEntry) => void;
}): JSX.Element {
  return (
    <ol className="wg">
      {days.map(({ day, entries }) => (
        <li key={day} className="wg-day" data-past={day < today ? 'true' : undefined}>
          <p className="wg-day__name" aria-label={longDay(day)}>
            <span>{weekdayWord(day)}</span>
            <b className="nv-num" data-today={day === today ? 'true' : undefined}>
              {dayNumber(day)}
            </b>
          </p>
          {entries.length === 0 ? (
            <p className="wg-free">Libre</p>
          ) : (
            <ul className="wg-list">
              {entries.map((entry) => (
                <li key={entry.key}>
                  <Entry
                    entry={entry}
                    onOpen={() => {
                      onOpen(entry);
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ol>
  );
}

function Entry({ entry, onOpen }: { entry: WeekEntry; onOpen: () => void }): JSX.Element {
  if (entry.kind === 'content') {
    const { row } = entry;
    const done = row.standing === 'done' || row.standing === 'dropped';
    return (
      <button type="button" className="wg-entry" data-state={done ? 'done' : 'open'} onClick={onOpen}>
        <Icon name={done ? 'done' : STOCK_ICONS[row.request.category]} />
        <span className="wg-entry__title">{DROP_CATEGORY_LABELS[row.request.category]}</span>
        <span
          className="wg-entry__sub"
          data-warn={row.due.late || row.standing === 'redo' ? 'true' : undefined}
        >
          {row.due.late ? 'en retard' : STANDING_LABELS[row.standing].toLowerCase()}
        </span>
      </button>
    );
  }
  const { suggestion, standing, at } = entry;
  return (
    <button type="button" className="wg-entry" data-state={standing} onClick={onOpen}>
      <Icon name={standing === 'done' ? 'done' : 'calendar'} />
      <span className="wg-entry__title">{suggestion.title}</span>
      <span className="wg-entry__sub nv-num">
        {standing === 'done' ? 'faite' : standing === 'waiting' ? `${at}, sans réponse` : at}
      </span>
    </button>
  );
}
