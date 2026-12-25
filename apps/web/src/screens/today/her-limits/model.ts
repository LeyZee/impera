import {
  ABSENCE_IN_PAST_UNPROCESSABLE,
  STOPS_FULL_UNPROCESSABLE,
  type CreatorAbsence,
  type CreatorLimits,
} from '@impera/contracts';

import { dayMonth } from '@/scheduling/time';

/** Her absence in words: « Absente le 24 nov. », « Absente du 24 nov. au 26 nov. », « en ce moment » when it covers today. */
export function absenceWords(absence: Pick<CreatorAbsence, 'startsOn' | 'endsOn'>, today: string): string {
  const now = absence.startsOn <= today && today <= absence.endsOn;
  if (now)
    return absence.endsOn === today
      ? 'Absente aujourd’hui'
      : `Absente jusqu’au ${dayMonth(absence.endsOn)} inclus`;
  return absence.startsOn === absence.endsOn
    ? `Absente le ${dayMonth(absence.startsOn)}`
    : `Absente du ${dayMonth(absence.startsOn)} au ${dayMonth(absence.endsOn)}`;
}

/** Her line after « : »: no capital, but one she wrote whole in capitals stays. */
const afterColon = (text: string): string =>
  /^\p{Lu}\p{Lu}/u.test(text) ? text : text.charAt(0).toLocaleLowerCase('fr') + text.slice(1);

/**
 * What the chatter reads first of her (Charles, 21/11): her absence now or the next, then what she no longer does. They
 * come before her sheet's lines in « Elle, en trois lignes »: they are newer than the sheet, and the owner updates it.
 */
export function limitLinesOf(limits: CreatorLimits | undefined): readonly string[] {
  if (limits === undefined) return [];
  const lines: string[] = [];
  const next = limits.absences[0];
  if (next !== undefined)
    lines.push(`${absenceWords(next, limits.today)}${next.note === null ? '' : ` : ${next.note}`}`);
  for (const stop of limits.stops) lines.push(`Ne fait plus : ${afterColon(stop.what)}`);
  return lines;
}

/** What a refusal of the server says to her. */
export function refusalWords(code: string): string {
  if (code === ABSENCE_IN_PAST_UNPROCESSABLE) return 'Une absence se dit à l’avance, ou le jour même.';
  return code === STOPS_FULL_UNPROCESSABLE
    ? 'Ta liste est pleine : retire une ligne qui ne sert plus, ou écris à l’agence.'
    : 'Ça n’a pas été pris. Vérifie les jours et réessaie.';
}
