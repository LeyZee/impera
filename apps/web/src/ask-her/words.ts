import { addDays, clockAt, dayOf, longDay, readerZone } from '@/scheduling/time';
import type { Outcome } from '@/screens/agenda/api';
import { NOT_SENT } from '@/screens/agenda/api';

/** « de Lina », « d’Anna ». */
export const ofName = (name: string): string =>
  /^[aeiouyàâäéèêëîïôöùûüh]/iu.test(name) ? `d’${name}` : `de ${name}`;

/** « à 19 h », « demain à 12 h », « vendredi 26 décembre à 12 h », in the reader's time. */
export function momentWords(instant: string, now: Date, zone: string): string {
  const day = dayOf(instant, zone);
  const today = dayOf(now, zone);
  const clock = `à ${clockAt(instant, zone)}`;
  if (day === today) return clock;
  return day === addDays(today, 1) ? `demain ${clock}` : `${longDay(day)} ${clock}`;
}

/** « Lina la reçoit à 19 h », or where it waits for her when she has chosen no moment. */
export const whenRead = (creatorName: string, readAt: string | null, now: Date): string =>
  readAt === null
    ? `${creatorName} la trouvera en ouvrant Impera`
    : Date.parse(readAt) <= now.getTime()
      ? `${creatorName} l’a reçue`
      : `${creatorName} la reçoit ${momentWords(readAt, now, readerZone())}`;

/** The same, for what already happened: « 18 h 13 », « Hier, 18 h 13 ». */
export function agoWords(instant: string, now: Date, zone: string): string {
  const day = dayOf(instant, zone);
  const today = dayOf(now, zone);
  const clock = clockAt(instant, zone);
  if (day === today) return clock;
  return day === addDays(today, -1) ? `Hier, ${clock}` : `${longDay(day)}, ${clock}`;
}

const REFUSED: Readonly<Record<string, string>> = {
  creator_questions_closed_conflict: 'L’agence n’a pas encore ouvert les questions.',
  creator_question_subject_conflict: 'Elle n’en parle pas. Change de sujet.',
  creator_question_moved_conflict: 'Ça a changé entre-temps. Regarde où ça en est.',
  creator_question_not_found: 'Cette question n’est plus là.',
  creator_question_shift_forbidden: 'Ses réponses s’ouvrent pendant ton shift.',
};

/** Why a gesture did nothing, in one sentence. */
export const failureWords = (outcome: Exclude<Outcome<null>, { kind: 'ok' }>): string =>
  outcome.kind === 'refused'
    ? (REFUSED[outcome.code] ?? 'Ça n’a pas été pris. Réessaie dans un moment.')
    : NOT_SENT[outcome.kind];

export const AUDIENCE_WORDS = { fans: 'Les fans aussi', team: 'L’équipe seulement' } as const;
export const LASTS_WORDS = { always: 'Tout le temps', week: 'Cette semaine' } as const;
