import { longDay } from '@/scheduling/time';
import { isDone, lineWords, type WeekDay } from '@/screens/agenda/her-week-list';

/* « Ta semaine » on her Aujourd'hui, in one ring: how much is left, and what comes after today. Pure. */

/** Lines shown at most: her week lists the rest. */
const UPCOMING_SHOWN = 2;

const NUMBERS = ['', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf'] as const;

/** « Encore trois choses », « Tout est fait ». */
export function leftWords(left: number): string {
  if (left <= 0) return 'Tout est fait';
  const count = NUMBERS[left] ?? String(left);
  return `Encore ${count} ${left > 1 ? 'choses' : 'chose'}`;
}

/** What comes after today, still to do and already hers: a proposal is answered in « Pour toi ». */
export function upcomingOf(
  days: readonly WeekDay[],
  today: string,
): readonly { readonly key: string; readonly title: string; readonly day: string; readonly when: string }[] {
  return days
    .filter((one) => one.day > today)
    .flatMap((one) =>
      one.lines
        .filter((line) => line.kind !== 'suggestion' && !isDone(line))
        .map((line) => {
          const when = longDay(one.day);
          return {
            key: `${one.day} ${line.key}`,
            title: lineWords(line).title,
            day: one.day,
            when: when.charAt(0).toUpperCase() + when.slice(1),
          };
        }),
    )
    .slice(0, UPCOMING_SHOWN);
}
