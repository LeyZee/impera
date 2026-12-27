import type { TrophyCase } from '@impera/contracts';

import { CREATOR_MEDALS, isCreatorMedal, type CreatorMedalKind } from '@/rewards/creator-art';
import { addDays } from '@/scheduling/time';
import type { BraidLink } from '@/shell/figures/neon/Neon';

/** Her streak as Moi draws it: its days, one link a day up to the medal at its end, and one sentence. */
export interface StreakView {
  readonly days: number;
  /** « jours de suite »; « jours » alone once a day of rest sits inside it. */
  readonly unit: string;
  readonly links: readonly BraidLink[];
  readonly medal: { readonly kind: CreatorMedalKind; readonly days: number; readonly earned: boolean };
  readonly line: string;
}

/** The most links that still read one by one on a phone: past it, a link holds a few days and fills up. */
const LINKS_AT_MOST = 20;
/** How long a fresh start is greeted as one. */
const FRESH_DAYS = 3;

const plural = (days: number): string => `${String(days)} jour${days > 1 ? 's' : ''}`;

const medalOf = (days: number): CreatorMedalKind | null =>
  Object.keys(CREATOR_MEDALS)
    .filter(isCreatorMedal)
    .find((kind) => CREATOR_MEDALS[kind].days === days) ?? null;

/** The milestone before this one, 0 for the first: where the stretch on screen starts. */
const milestoneBefore = (days: number): number =>
  Math.max(0, ...Object.values(CREATOR_MEDALS).flatMap((one) => (one.days < days ? [one.days] : [])));

/**
 * Nothing before the second day: one day is no streak, and nothing is said of a streak that ended. The days, the
 * milestones and the day of rest are the server's; here only which stretch shows, from one medal to the next.
 */
export function streakViewOf(read: TrophyCase | undefined, today: string): StreakView | null {
  const streak = read?.streaks.find((one) => one.kind === 'day');
  const run = streak?.run;
  if (streak === undefined || run === undefined || streak.current < 2) return null;
  const days = streak.current;
  // On the day a medal is won, and past the last one, the stretch that led to it stays, whole.
  const won = run.milestone !== null && (days === run.milestone || run.next === null);
  const target = won ? run.milestone : run.next;
  const kind = target === null ? null : medalOf(target);
  if (target === null || kind === null) return null;
  const from = milestoneBefore(target);
  const step = Math.ceil((target - from) / LINKS_AT_MOST);
  const lit = Math.min(days, target) - from;
  const links: BraidLink[] = Array.from({ length: Math.ceil((target - from) / step) }, (_, i) => ({
    lit: Math.min(1, Math.max(0, (lit - i * step) / Math.min(step, target - from - i * step))),
  }));
  const { pause } = run;
  if (pause !== null && pause.after >= from && pause.after < target)
    links.splice(Math.ceil((pause.after - from) / step), 0, 'rest');
  return {
    days,
    unit: pause === null ? 'jours de suite' : 'jours',
    links,
    medal: { kind, days: target, earned: won },
    line: lineOf({ days, best: streak.best, target, next: run.next, won, rested: pause?.on ?? null, today }),
  };
}

function lineOf({
  days,
  best,
  target,
  next,
  won,
  rested,
  today,
}: {
  days: number;
  best: number;
  target: number;
  next: number | null;
  won: boolean;
  rested: string | null;
  today: string;
}): string {
  if (won)
    return next === null
      ? 'Tu as toutes les médailles de série.'
      : `Ta médaille des ${String(target)} jours est à toi. La suivante, à ${String(next)}.`;
  // A weekday names one day only within the week.
  if (rested !== null && rested > addDays(today, -7))
    return `${weekday(rested)}, tu as soufflé. Ta série tient.`;
  if (days <= FRESH_DAYS && best > days)
    return `C’est reparti. Ta plus longue série reste à ${plural(best)}.`;
  return `Encore ${plural(target - days)} avant ta médaille.`;
}

function weekday(day: string): string {
  const name = new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'UTC' });
  return name.charAt(0).toUpperCase() + name.slice(1);
}
