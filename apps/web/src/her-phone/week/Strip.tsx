import { useEffect, useState, type JSX } from 'react';

import type { PhoneDay } from './lines';

import { dayNumber, longDay } from '@/scheduling/time';
import { isDone } from '@/screens/agenda/her-week-list';

const WEEKDAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', timeZone: 'UTC' });
const nameOf = (day: string): string => WEEKDAY.format(new Date(`${day}T12:00:00Z`)).replace('.', '');

/** Dots under a day at most: more says nothing more. */
const DOTS = 3;

/** The day under her eyes: the last section whose top went past the strip. */
function useDayRead(days: readonly PhoneDay[]): string | null {
  const [read, setRead] = useState<string | null>(null);
  const key = days.map((day) => day.day).join();
  useEffect(() => {
    const look = (): void => {
      let last: string | null = null;
      for (const day of key.split(',')) {
        const top = document.getElementById(`hp-day-${day}`)?.getBoundingClientRect().top;
        if (top !== undefined && top <= 200) last = day;
      }
      setRead(last);
    };
    // The page may scroll in the document or in the shell's own box: heard on the way down, wherever it is.
    addEventListener('scroll', look, { capture: true, passive: true });
    return () => {
      removeEventListener('scroll', look, { capture: true });
    };
  }, [key]);
  return read;
}

/** Her seven days, always under her thumb: each its number and a dot per thing, full once done; one touch goes there. */
export function Strip({
  days,
  today,
  onDay,
}: {
  days: readonly PhoneDay[];
  today: string;
  onDay: (day: string) => void;
}): JSX.Element {
  const read = useDayRead(days) ?? today;
  // On her Sunday the week that comes has today above it: eight days, the strip keeps the seven that come.
  const seven = days.slice(-7);
  return (
    <nav className="hp-strip" aria-label="Les jours de ta semaine">
      {seven.map((day) => {
        const things = [
          ...day.lines.filter((line) => line.kind !== 'suggestion').map(isDone),
          ...day.cams.map(() => false),
        ];
        const left = things.filter((done) => !done).length;
        return (
          <button
            key={day.day}
            type="button"
            aria-current={day.day === read ? 'date' : undefined}
            data-today={day.day === today || undefined}
            aria-label={`${longDay(day.day)}, ${left === 0 ? 'rien à faire' : `${String(left)} à faire`}`}
            onClick={() => {
              onDay(day.day);
            }}
          >
            <span>{nameOf(day.day)}</span>
            <b className="nv-num">{dayNumber(day.day)}</b>
            <i aria-hidden="true">
              {things.slice(0, DOTS).map((done, index) => (
                <u key={index} data-done={done || undefined} />
              ))}
            </i>
          </button>
        );
      })}
    </nav>
  );
}
