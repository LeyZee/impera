import type { TicketDay } from '@impera/contracts';
import type { JSX } from 'react';

import { Chips } from './Chips';
import { dayWords } from './model';

import { clockAt } from '@/scheduling/time';

/** Where a cam really fits in her days: the hours of each part she left free, on her clock. */
export function SlotDays({
  days,
  value,
  zone,
  now,
  without,
  onChange,
}: {
  days: readonly TicketDay[];
  value: string | undefined;
  zone: string;
  now: Date;
  /** The hour she is asked already: not offered as another. */
  without?: string | null;
  onChange: (startsAt: string) => void;
}): JSX.Element {
  return (
    <>
      {days.map((day) => {
        const starts = day.starts.filter((start) => start !== without);
        const [first] = starts;
        if (first === undefined) return null;
        const title = dayWords(first, zone, now);
        return (
          <div key={day.from} className="at-day">
            <p className="at-day__title">
              {title}
              <small>
                libre de {clockAt(day.from, zone)} à {clockAt(day.to, zone)}
              </small>
            </p>
            <Chips
              label={title}
              options={starts.map((start) => [start, clockAt(start, zone)] as const)}
              value={value}
              onChange={onChange}
            />
          </div>
        );
      })}
    </>
  );
}
