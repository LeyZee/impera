import {
  replyOpenAt,
  type AgencyInsights,
  type AgentHours,
  type CreatorId,
  type FansOnline,
  type FansOnlineDay,
  type ReleaseSettings,
  type Shift,
} from '@impera/contracts';

import { addDays, clockOf, weekdayOf, zonedInstant } from '@/scheduling/time';

/* « Ses fans en ligne » (« OK maquette », Charles, 26/12), pure: the counts are the server's, the team its planning's. */

/** Its page and its tile, one name. */
export const ONLINE_TITLE = 'Ses fans en ligne';

const DAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;
const HOURS_A_DAY = 24;
export const HOURS: readonly number[] = Array.from({ length: HOURS_A_DAY }, (_, hour) => hour);
/** A gap is said under the day's hours when it covers this share of its busiest one; under it, few wait. */
const WORTH_SAYING = 0.5;

const spoken = new Intl.ListFormat('fr', { type: 'conjunction' });
const capital = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

/** `day` from 0, Monday. */
export const dayName = (day: number): string => DAYS[day] ?? '';
export const DayName = (day: number): string => capital(dayName(day));
/** « 21 h »; the hour a day ends at reads « minuit ». */
export const hourWord = (hour: number): string => (hour === HOURS_A_DAY ? 'minuit' : clockOf(hour * 60));
export const fansWords = (count: number): string =>
  `${String(count)}\u00a0fan${count > 1 ? 's' : ''} en ligne`;

/** Who answers at each hour of each day, Monday first. */
export type Week = readonly (readonly boolean[])[];

/** The first of the strongest hours; `null` when nobody was there. */
export function topOf(
  hours: FansOnlineDay['hours'],
): { readonly hour: number; readonly online: number } | null {
  const online = Math.max(...hours.map((value) => value ?? 0));
  return online === 0 ? null : { hour: hours.indexOf(online), online };
}

/** The day whose best hour is the strongest of her week. */
export function bestDayOf(days: readonly FansOnlineDay[]): number | null {
  const tops = days.map((day) => topOf(day.hours)?.online ?? 0);
  const most = Math.max(0, ...tops);
  return most === 0 ? null : tops.indexOf(most);
}

/** « Dimanche, 21 h »; the day alone when its hour changes from one week to the next; `null` without an answer. */
export function answerOf({ days }: Pick<FansOnline, 'days'>): string | null {
  const best = bestDayOf(days);
  const day = best === null ? undefined : days[best];
  const top = day === undefined ? null : topOf(day.hours);
  if (best === null || day === undefined || top === null) return null;
  return day.clear ? `${DayName(best)}, ${hourWord(top.hour)}` : `Le ${dayName(best)}`;
}

/** What holds the answer back, or the weeks behind it. */
export function basisOf(online: FansOnline, dayWords: (day: string) => string): string {
  if (online.stoppedOn !== null) return `Compté jusqu’au ${dayWords(online.stoppedOn)}`;
  if (online.weeks === 1) return 'Une seule semaine comptée, à confirmer';
  return `En moyenne, ces ${String(online.weeks)} dernières semaines`;
}

/** Her team's shifts of the seven days from `today`, laid on her week: an hour is held when at least half of it is. */
export function teamWeek(
  planning: { readonly shifts: readonly Pick<Shift, 'creatorId' | 'startsAt' | 'endsAt'>[] },
  creatorId: CreatorId,
  timeZone: string,
  today: string,
): Week {
  const shifts = planning.shifts
    .filter((shift) => shift.creatorId === creatorId)
    .map((shift) => [Date.parse(shift.startsAt), Date.parse(shift.endsAt)] as const);
  return weekFrom(today, (day, hour) => {
    const from = zonedInstant(day, hour * 60, timeZone).getTime();
    const half = 30 * 60_000;
    const held = shifts.reduce(
      (sum, [start, end]) => sum + Math.max(0, Math.min(end, from + 2 * half) - Math.max(start, from)),
      0,
    );
    return held >= half;
  });
}

/** When she may answer by herself, by her hours. */
export const lyahWeek = (hours: AgentHours, timeZone: string, today: string): Week =>
  weekFrom(today, (day, hour) => replyOpenAt(hours, timeZone, zonedInstant(day, hour * 60 + 30, timeZone)));

export const neverWeek: Week = DAYS.map(() => HOURS.map(() => false));

/** Seven days read from `today` on, put back Monday first. */
function weekFrom(today: string, at: (day: string, hour: number) => boolean): Week {
  const dates = DAYS.map((_, index) => addDays(today, index));
  return DAYS.map((_, index) => {
    const day = dates.find((date) => weekdayOf(date) === index + 1) ?? today;
    return HOURS.map((hour) => at(day, hour));
  });
}

/** Hours in a row, `to` not included. */
export interface Run {
  readonly from: number;
  readonly to: number;
}

export function runsOf(held: readonly boolean[]): Run[] {
  const runs: Run[] = [];
  for (const [hour, on] of held.entries()) {
    const last = runs.at(-1);
    if (!on) continue;
    if (last?.to === hour) runs[runs.length - 1] = { from: last.from, to: hour + 1 };
    else runs.push({ from: hour, to: hour + 1 });
  }
  return runs;
}

/** « 14 h à 20 h », « 9 h à 12 h et 18 h à minuit ». */
export const runsWords = (runs: readonly Run[]): string =>
  spoken.format(runs.map(({ from, to }) => `${hourWord(from)} à ${hourWord(to)}`));

/** « dès 20 h » when it goes past midnight, « jusqu'à 14 h », « de 2 h à 14 h »; nothing for a whole day. */
export function runWords({ from, to }: Run): string {
  if (from === 0) return to === HOURS_A_DAY ? '' : `jusqu’à ${hourWord(to)}`;
  return to === HOURS_A_DAY ? `dès ${hourWord(from)}` : `de ${hourWord(from)} à ${hourWord(to)}`;
}

export interface Gap extends Run {
  /** Nobody at all; Lyah alone; or no one of the team, Lyah's hours not being this reader's. */
  readonly who: 'nobody' | 'lyah' | 'no_team';
  /** Her fans online at its strongest hour. */
  readonly online: number;
  /** It covers the hour her fans are the most online, that day. */
  readonly worst: boolean;
}

/** The gap of the team that leaves the most fans, nobody's before Lyah's; `null` when it leaves few. */
export function gapOf(
  day: FansOnlineDay,
  team: readonly boolean[],
  lyah: readonly boolean[] | null,
): Gap | null {
  const top = topOf(day.hours);
  if (top === null) return null;
  const gaps = (who: Gap['who'], held: readonly boolean[]): Gap[] =>
    runsOf(held).map((run) => ({
      ...run,
      who,
      online: Math.max(...day.hours.slice(run.from, run.to).map((value) => value ?? 0)),
      worst: who === 'nobody' && day.clear && top.hour >= run.from && top.hour < run.to,
    }));
  const alone = team.map((on) => !on);
  const found =
    lyah === null
      ? [gaps('no_team', alone)]
      : [
          gaps(
            'nobody',
            alone.map((on, hour) => on && lyah[hour] !== true),
          ),
          gaps(
            'lyah',
            alone.map((on, hour) => on && lyah[hour] === true),
          ),
        ];
  for (const ofWho of found) {
    const widest = ofWho.toSorted((a, b) => b.online - a.online)[0];
    if (widest !== undefined && widest.online > top.online * WORTH_SAYING) return widest;
  }
  return null;
}

export function gapTitle(gap: Gap): string {
  const who = {
    nobody: 'Personne en poste',
    lyah: 'Lyah répond seule',
    no_team: 'Personne de l’équipe en poste',
  }[gap.who];
  return [who, runWords(gap)].filter(Boolean).join(' ');
}

/** « le mardi et le samedi ». */
export const theDays = (weekdays: readonly number[]): string =>
  spoken.format(weekdays.toSorted((a, b) => a - b).map((weekday) => `le ${dayName(weekday - 1)}`));

/** Where the Mass DM falls among that day's fans; `null` before her days are chosen. */
export function massDmLine(
  day: number,
  online: FansOnlineDay,
  settings: ReleaseSettings | null,
): { readonly title: string; readonly detail: string; readonly hour: number | null } {
  if (settings === null || settings.days.length === 0)
    return { title: 'Aucun jour de sortie', detail: 'Impera ne prépare rien pour l’instant', hour: null };
  if (!settings.days.includes(day + 1))
    return {
      title: `Aucune sortie le ${dayName(day)}`,
      detail: `Elles partent ${theDays(settings.days)}`,
      hour: null,
    };
  const hour = Math.floor(settings.massDmMinute / 60);
  const there = online.hours[hour] ?? null;
  return {
    title: `Mass DM à ${clockOf(settings.massDmMinute)}`,
    detail: there === null ? 'L’heure qui suit n’est pas comptée' : `${fansWords(there)} à cette heure-là`,
    hour,
  };
}

/** The day's sales hour by hour, every day together, in cents. */
export const salesByHour = (hours: AgencyInsights['hours']): number[] =>
  HOURS.map((hour) => hours.reduce((sum, row) => sum + (row[hour] ?? 0), 0));

/** The hour the fans of these days, put together, are the most online (ADR 0205 § 7); it never moves an hour itself. */
export interface Proposal {
  readonly title: string;
  readonly detail: string;
  /** Who answers then; `null` while it is not known. */
  readonly onDuty: string | null;
  /** The hour to put the Mass DM at; `null`, it is already there. */
  readonly hour: number | null;
}

export function proposalOf(
  online: Pick<FansOnline, 'days'>,
  weekdays: readonly number[],
  massDmMinute: number,
  who: { readonly team: Week | null; readonly lyah: Week | null },
): Proposal | null {
  const chosen = weekdays
    .toSorted((a, b) => a - b)
    .flatMap((weekday) => {
      const day = online.days[weekday - 1];
      return day === undefined ? [] : [{ weekday, day }];
    });
  // Nothing is proposed when the hour changes from one week to the next on half of these days or more.
  if (chosen.length === 0 || chosen.filter(({ day }) => day.clear).length * 2 <= chosen.length) return null;
  const together = HOURS.map((hour) => {
    const known = chosen.flatMap(({ day }) => day.hours[hour] ?? []);
    // An hour set apart on one of them says nothing of the others' together.
    return known.length < chosen.length
      ? null
      : Math.round(known.reduce((sum, value) => sum + value, 0) / known.length);
  });
  const top = topOf(together);
  if (top === null) return null;
  const now = Math.floor(massDmMinute / 60);
  const there = together[now] ?? null;
  const names = capital(spoken.format(chosen.map(({ weekday }) => dayName(weekday - 1))));
  const fans = `${String(top.online)}\u00a0fan${top.online > 1 ? 's' : ''}`;
  return {
    title:
      now === top.hour
        ? 'Le Mass DM part quand ils sont le plus en ligne'
        : `${names}${chosen.length > 1 ? ' réunis' : ''}, le plus de fans vers ${hourWord(top.hour)}`,
    detail:
      now === top.hour
        ? fansWords(top.online)
        : there === null
          ? fansWords(top.online)
          : `${fans}, contre ${String(there)} à ${clockOf(massDmMinute)}`,
    onDuty:
      who.team === null
        ? null
        : onDutyWords(
            top.hour,
            chosen.map(({ weekday }) => weekday),
            who.team,
            who.lyah,
          ),
    hour: now === top.hour ? null : top.hour,
  };
}

function onDutyWords(hour: number, weekdays: readonly number[], team: Week, lyah: Week | null): string {
  const without = weekdays.filter((weekday) => team[weekday - 1]?.[hour] !== true);
  const held = weekdays.filter((weekday) => !without.includes(weekday));
  // The earliest end among them: true of every one.
  const until = Math.min(
    ...held.map(
      (weekday) =>
        runsOf(team[weekday - 1] ?? []).find((run) => run.from <= hour && hour < run.to)?.to ?? hour,
    ),
  );
  const onShift = `chatteur en poste jusqu’à ${hourWord(until)}`;
  if (without.length === 0) return capital(onShift);
  const alone = without.filter((weekday) => lyah?.[weekday - 1]?.[hour] !== true);
  const [who, days] =
    alone.length === 0
      ? ['Lyah répond seule', without]
      : [lyah === null ? 'Personne de l’équipe en poste' : 'Personne en poste', alone];
  if (days.length === weekdays.length) return `${who} à cette heure-là`;
  // Some days nobody, some days Lyah: only the worst is said, « les autres jours » would mix hers with the team's.
  if (days.length < without.length) return `${who} ${theDays(days)}`;
  const others = held.length === 1 ? capital(theDays(held)) : 'Les autres jours';
  return `${who} ${theDays(days)}. ${others}, ${onShift}`;
}
