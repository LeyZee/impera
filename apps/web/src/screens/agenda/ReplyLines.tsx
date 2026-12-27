import type { CreatorAccountShift } from '@impera/contracts';
import { useId, type JSX } from 'react';

import { repliesOn } from './replies';

import { initialOf } from '@/lib/utils';
import { addDays, longDay } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';

/** « Aujourd’hui », « Demain », « samedi 26 décembre »: the day above its people. */
function dayWords(day: string, today: string): string {
  if (day === today) return 'Aujourd’hui';
  if (day === addDays(today, 1)) return 'Demain';
  const long = longDay(day);
  return long.charAt(0).toUpperCase() + long.slice(1);
}

/** How many days a week's card names: tonight, tomorrow, the day after; the rest is the month's. */
const DAYS_SHOWN = 3;

/**
 * « Qui répond à tes fans » (CR-05 c3): the people of her accounts, day by day, a name and its hours each, nothing else
 * of them. Today only names who answers now or later: a shift over since last night would read as tonight's. A card of
 * her week that she can fold away on this device; none when nobody is planned.
 */
export function RepliesCard({
  shifts,
  days,
  today,
  zone,
  onHide,
}: {
  shifts: readonly CreatorAccountShift[];
  /** The days it may name: the day shown alone, or her week from today on. */
  days: readonly string[];
  today: string;
  zone: string;
  onHide: () => void;
}): JSX.Element | null {
  const id = useId();
  const now = useNow().getTime();
  const ahead = shifts.filter((shift) => Date.parse(shift.endsAt) > now);
  const planned = days
    .map((day) => ({ day, lines: repliesOn(day === today ? ahead : shifts, day, zone) }))
    .filter((one) => one.lines.length > 0)
    .slice(0, DAYS_SHOWN);
  if (planned.length === 0) return null;
  // One platform goes without its name: it is said only to tell two apart.
  const several = new Set(planned.flatMap((one) => one.lines.map((line) => line.platform))).size > 1;
  return (
    <section className="nv-plate nv-plate--pad ag-replies" aria-labelledby={id}>
      <header className="ag-replies__head">
        <h2 className="nv-h2" id={id}>
          Qui répond à tes fans
        </h2>
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm"
          aria-label="Masquer qui répond à tes fans"
          onClick={onHide}
        >
          Masquer
        </button>
      </header>
      {planned.map(({ day, lines }) => (
        <div key={day} className="ag-replies__day">
          {days.length === 1 ? null : <h3 className="nv-eyebrow">{dayWords(day, today)}</h3>}
          <ul>
            {lines.flatMap((line) =>
              line.replies.map((reply) => (
                <li key={`${line.platform}-${reply.key}`} className="ag-replies__one">
                  <span className="nv-avatar" aria-hidden="true">
                    {initialOf(reply.name)}
                  </span>
                  <b>{reply.name}</b>
                  <span className="nv-num">{several ? `${line.label}, ${reply.when}` : reply.when}</span>
                </li>
              )),
            )}
          </ul>
        </div>
      ))}
    </section>
  );
}
