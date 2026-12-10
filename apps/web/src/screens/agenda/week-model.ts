import type { CreatorWeek, DeliveryLine, HerShootDay, ShootItem, WeekNeed } from '@impera/contracts';

import { addDays, clockAt, daysFrom, dayOf, longDay, shortDay } from '@/scheduling/time';

/** What each line of her delivery is, in her words (plural: « 1 sur 3 »). */
export const NEED_WORDS: Readonly<Record<WeekNeed, string>> = {
  script: 'Scripts',
  feed_shoot: 'Séances boudoir',
  feed_video: 'Vidéos du jour',
  mass_dm: 'Pour les relances',
  idea: 'Idées',
  reveal_story: 'Stories',
  instagram_post: 'Posts Instagram',
  instagram_reel: 'Reels Instagram',
  instagram_story: 'Photos de ta journée',
};

/** The day her eyes go to first: today's or the next shooting day not done; else the last one. */
export function nextDay(days: readonly HerShootDay[], today: string): HerShootDay | null {
  const ahead = days.filter((day) => day.day >= today);
  const open = days.find((day) => day.items.some((item) => !item.done));
  return ahead.find((day) => day.items.some((item) => !item.done)) ?? ahead[0] ?? open ?? days.at(-1) ?? null;
}

/** Whether her week has anything to show: the agency sent it. */
export const hasWeek = (week: CreatorWeek): boolean => week.shootDays.length > 0 || week.delivery !== null;

/**
 * Whether a suggestion of her agenda is one of the days of a week still to accept: then « Accepter ma semaine » is
 * the only way to say yes, and the suggestion shows no « Accepter / Non merci » of its own (choice of 21/11, MOD-05).
 */
export function heldByWeek(week: CreatorWeek | undefined, suggestionId: string): boolean {
  if (week?.toAccept !== true) return false;
  return (
    week.shootDays.some((day) => day.suggestionId === suggestionId) ||
    week.delivery?.suggestionId === suggestionId
  );
}

/** « 2 / 3 » of a shooting day: the lines shot, of all. */
export function progressOf(day: HerShootDay): { readonly done: number; readonly total: number } {
  return { done: day.items.filter((item) => item.done).length, total: day.items.length };
}

/** Every line of her shooting days, shot or not: the first step of her week. */
export function shotOf(days: readonly HerShootDay[]): { readonly done: number; readonly total: number } {
  return days.reduce(
    (sum, day) => {
      const { done, total } = progressOf(day);
      return { done: sum.done + done, total: sum.total + total };
    },
    { done: 0, total: 0 },
  );
}

/** Everything her week asks her to drop, and what arrived: the second step. */
export function droppedOf(lines: readonly DeliveryLine[]): { readonly done: number; readonly total: number } {
  return lines.reduce(
    (sum, line) => ({ done: sum.done + Math.min(line.received, line.asked), total: sum.total + line.asked }),
    { done: 0, total: 0 },
  );
}

/** « mer. 25 et sam. 28 »: her shooting days, short, in one glance. */
export function shootDaysWords(days: readonly HerShootDay[]): string {
  const words = days.map((day) => shortDay(day.day));
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} et ${words.at(-1) ?? ''}`;
}

/** « Aujourd’hui », « Demain », « Dans 3 jours », « Passé »: how far her shooting day is. */
export function dayWhen(day: string, today: string): string {
  const days = daysFrom(today, day);
  if (days === 0) return 'Aujourd’hui';
  if (days === 1) return 'Demain';
  if (days < 0) return 'Passé';
  return `Dans ${String(days)} jours`;
}

/** « dim. 29, 23 h »: her deadline, short, in her zone. */
export const dueShort = (dueAt: string, zone: string): string =>
  `${shortDay(dayOf(dueAt, zone))}, ${clockAt(dueAt, zone)}`;

/** « ce soir », « demain soir », « dans 6 jours », « passé »: how long she has left. */
export function dueIn(dueAt: string, zone: string, today: string, now: number = Date.now()): string {
  if (Date.parse(dueAt) <= now) return 'passé';
  const due = dayOf(dueAt, zone);
  if (due === today) return 'ce soir';
  if (due === addDays(today, 1)) return 'demain soir';
  return `dans ${String(daysFrom(today, due))} jours`;
}

/** « À livrer avant dimanche 29 novembre, 23 h »: her deadline in her zone. */
export function dueWords(dueAt: string, zone: string): string {
  return `À livrer avant ${longDay(dayOf(dueAt, zone))}, ${clockAt(dueAt, zone)}`;
}

/** What is left to drop, line by line, for « Livrer ma semaine »; empty once everything arrived. */
export const leftToDrop = (lines: readonly DeliveryLine[]): readonly DeliveryLine[] =>
  lines.filter((line) => line.received < line.asked);

/*
 * « Ce sont des propositions » (maquette « vue de Léa », 03/12, validée par Charles): each line says what she chooses
 * herself, about how long it takes and what else it serves; her week says her days and about how long each one is.
 */

/** What she chooses herself, for the kinds where it is hers to choose. */
export const CHOICE_WORDS: Readonly<Partial<Record<WeekNeed, string>>> = {
  feed_shoot: 'Tu choisis la tenue et l’ambiance',
  instagram_post: 'Tu choisis les tenues',
  instagram_story: 'Ce que tu veux, sur le vif',
};

/** About how long a line takes, from her rhythm; `null` when it has no time of its own or her rhythm says none. */
export function lineMinutes(
  item: Pick<ShootItem, 'need' | 'count'>,
  kinds: CreatorWeek['kinds'],
): number | null {
  const each = kinds[item.need]?.minutesEach ?? 0;
  return each === 0 ? null : each * item.count;
}

/** About how long a shooting day takes, its lines together; `null` when none says. */
export function dayMinutes(day: HerShootDay, kinds: CreatorWeek['kinds']): number | null {
  const all = day.items.map((item) => lineMinutes(item, kinds)).filter((minutes) => minutes !== null);
  return all.length === 0 ? null : all.reduce((sum, minutes) => sum + minutes, 0);
}

/** « environ 40 min », « environ 1 h 30 », « environ 4 h »: rounded to 5 min under an hour, to the quarter above. */
export function aboutWords(minutes: number): string {
  const step = minutes < 60 ? 5 : 15;
  const round = Math.max(step, Math.round(minutes / step) * step);
  if (round < 60) return `environ ${String(round)} min`;
  const rest = round % 60;
  return `environ ${String(Math.floor(round / 60))} h${rest === 0 ? '' : ` ${String(rest)}`}`;
}

const WEEKDAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' });

/**
 * « Ta semaine : mardi et samedi, environ 4 h chacun. »: her days, and their length when they are about the same;
 * otherwise each day says its own.
 */
export function weekHeadline(days: readonly HerShootDay[], kinds: CreatorWeek['kinds']): string {
  const names = days.map((day) => WEEKDAY.format(new Date(`${day.day}T12:00:00Z`)));
  const list =
    names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${names.at(-1) ?? ''}`;
  if (list === '') return 'Ta semaine';
  const lengths = days.map((day) => dayMinutes(day, kinds));
  const words = lengths.map((minutes) => (minutes === null ? null : aboutWords(minutes)));
  const same = words[0] != null && words.every((word) => word === words[0]);
  if (!same) return `Ta semaine : ${list}.`;
  return days.length === 1
    ? `Ta semaine : ${list}, ${words[0] ?? ''}.`
    : `Ta semaine : ${list}, ${words[0] ?? ''} chacun.`;
}
