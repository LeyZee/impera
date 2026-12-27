import {
  RELEASE_QUIET_DAYS_MAX,
  RELEASE_REVIEW_DAYS_MAX,
  type ReleaseDays,
  type ReleaseSettings,
} from '@impera/contracts';

import { addDays, clockOf, dayOf, daysFrom, longDay, weekdayOf } from '@/scheduling/time';

/* What the card of her days says (ADR 0205 § 7), pure: the day to come and what it lacks are the server's. */

const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;
const EVERY_DAY = WEEKDAYS.length;
/** Rows in sight before the others fold. */
const ROWS = 3;

const nameOf = (weekday: number): string => WEEKDAYS[weekday - 1] ?? '';
const spoken = new Intl.ListFormat('fr', { type: 'conjunction' });

/** « Mardi et samedi », « Tous les jours ». */
export function daysWords(days: readonly number[]): string {
  if (days.length === EVERY_DAY) return 'Tous les jours';
  const words = spoken.format(days.toSorted((a, b) => a - b).map(nameOf));
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

/** « samedi »; the same weekday as today, a week from now, says its date. */
function dayWord(day: string, today: string): string {
  return daysFrom(today, day) >= EVERY_DAY ? longDay(day) : nameOf(weekdayOf(day));
}

/** What is asked of her for a day without a session: on its eve at the latest, since nothing is prepared for the day itself. */
export function sessionAsked(
  day: string,
  today: string,
): { readonly dueOn: string; readonly reason: string } {
  return { dueOn: addDays(day, -1), reason: `Pour la sortie de ${dayWord(day, today)}` };
}

export const chosenDays = (creator: Pick<ReleaseDays, 'settings'>): readonly number[] =>
  creator.settings?.days ?? [];

export interface DaysWords {
  readonly title: string;
  readonly detail: string;
  readonly missing: boolean;
}

/** One creator's line: alone it says her name in a sentence, in a list her name comes first. */
export function lineOf(creator: ReleaseDays, now: Date, alone: boolean): DaysWords {
  const { creatorName: name, settings, next, prepared } = creator;
  if (settings === null || settings.days.length === 0)
    return {
      title: alone ? `Les sorties de ${name} sont à l’arrêt` : `${name} : à l’arrêt`,
      detail: 'Impera ne prépare rien tant qu’aucun jour n’est choisi',
      missing: false,
    };
  const { storyMinute, postMinute, massDmMinute } = settings;
  const detail = `${daysWords(settings.days)}. Story ${clockOf(storyMinute)}, post ${clockOf(postMinute)}, Mass DM ${clockOf(massDmMinute)}`;
  if (next === null)
    return {
      title: alone ? `Les prochaines sorties de ${name} sont prêtes` : `${name} : prochaines sorties prêtes`,
      detail,
      missing: false,
    };
  const day = dayWord(next.day, dayOf(now, creator.timeZone));
  if (next.lacks === 'session')
    return {
      title: alone ? `Aucune séance prête pour ${day}` : `${name} : aucune séance prête pour ${day}`,
      detail,
      missing: true,
    };
  if (next.lacks === 'session_asked')
    return {
      title: alone ? `Séance demandée pour ${day}` : `${name} : séance demandée pour ${day}`,
      detail,
      missing: false,
    };
  if (next.lacks === 'persona')
    return {
      title: alone ? `La fiche de ${name} n’est pas active` : `${name} : sa fiche n’est pas active`,
      detail: 'Impera a besoin de sa fiche pour écrire ses textes',
      missing: true,
    };
  const which = prepared ? 'Sortie suivante' : 'Prochaine sortie';
  return { title: alone ? `${which} de ${name} : ${day}` : `${name} : ${day}`, detail, missing: false };
}

/** What the reader can still act on: a session already asked waits for her alone. */
const isMissing = ({ next }: Pick<ReleaseDays, 'next'>): boolean =>
  next !== null && next.lacks !== null && next.lacks !== 'session_asked';

/** Those whose next day lacks something first, always in sight; then the soonest, folded past three rows. */
export function rowsOf(creators: readonly ReleaseDays[]): {
  readonly shown: readonly ReleaseDays[];
  readonly folded: readonly ReleaseDays[];
} {
  const missing = creators.filter(isMissing);
  const soonest = (one: ReleaseDays): string => one.next?.day ?? 'none';
  const others = creators
    .filter((one) => !isMissing(one))
    .toSorted((a, b) => soonest(a).localeCompare(soonest(b)));
  const room = Math.max(0, ROWS - missing.length);
  return { shown: [...missing, ...others.slice(0, room)], folded: others.slice(room) };
}

/** The hours as the dialog holds them: none until the owner types it. */
export type SettingsDraft = {
  readonly [Field in keyof ReleaseSettings]: Field extends 'days'
    ? ReleaseSettings['days']
    : ReleaseSettings[Field] | null;
};

export const draftOf = (settings: ReleaseSettings | null): SettingsDraft =>
  settings ?? {
    days: [],
    storyMinute: null,
    postMinute: null,
    massDmMinute: null,
    reviewDays: null,
    quietDays: null,
  };

export interface DraftVerdict {
  readonly text: string;
  readonly wrong: boolean;
  /** What may be saved; `null` while something is missing. */
  readonly settings: ReleaseSettings | null;
}

const outside = (days: number | null, most: number): boolean => days !== null && (days < 1 || days > most);

/** What the days and hours typed would do, said under the fields before saving. */
export function verdictOf(draft: SettingsDraft, creator: ReleaseDays, unreadable: boolean): DraftVerdict {
  const { days, storyMinute, postMinute, massDmMinute, reviewDays, quietDays } = draft;
  const no = (text: string, wrong = false): DraftVerdict => ({ text, wrong, settings: null });
  const had = chosenDays(creator).length > 0;
  if (unreadable) return no('Une heure comme 21 h 30', true);
  if (postMinute !== null && massDmMinute !== null && massDmMinute <= postMinute)
    return no('Le Mass DM annonce le post : mets-le après', true);
  if (outside(reviewDays, RELEASE_REVIEW_DAYS_MAX))
    return no(`Le bilan arrive après 1 à ${String(RELEASE_REVIEW_DAYS_MAX)} jours`, true);
  if (outside(quietDays, RELEASE_QUIET_DAYS_MAX))
    return no(`Un fan ne parle plus après 1 à ${String(RELEASE_QUIET_DAYS_MAX)} jours`, true);
  if (days.length === 0 && !had) return no('Choisis au moins un jour');
  if (storyMinute === null || postMinute === null || massDmMinute === null) return no('Il manque une heure');
  const settings = {
    days: days.toSorted((a, b) => a - b),
    storyMinute,
    postMinute,
    massDmMinute,
    reviewDays,
    quietDays,
  };
  const changed = JSON.stringify(settings) !== JSON.stringify(creator.settings);
  const kept = creator.prepared && changed ? '. Ce qui est déjà préparé garde son heure' : '';
  const outcome =
    days.length === 0
      ? 'Aucun jour, Impera ne prépare plus rien'
      : `${daysWords(days)}, ${days.length > 1 ? `jusqu’à ${String(days.length)} sorties` : 'une sortie au plus'} par semaine`;
  return { text: `${outcome}${kept}`, wrong: false, settings };
}
