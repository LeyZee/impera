import type { SilentFan, SilentFans, SilentGroup } from '@impera/contracts';

import { dayOf, daysFrom, readerZone } from '@/scheduling/time';

export const GROUP_TITLES: Readonly<Record<SilentGroup, string>> = {
  recent: 'Arrivés cette semaine',
  older: 'Plus anciens',
  contacted: 'On leur a écrit, sans réponse',
};

const WEEKDAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', timeZone: 'UTC' });

/** « aujourd’hui », « hier », « il y a 4 jours », « il y a 3 semaines », « il y a 2 mois ». */
function sinceWords(at: string, now: Date, zone: string): string {
  const days = daysFrom(dayOf(at, zone), dayOf(now, zone));
  if (days <= 0) return 'aujourd’hui';
  if (days === 1) return 'hier';
  if (days < 14) return `il y a ${String(days)}\u00a0jours`;
  return days < 60
    ? `il y a ${String(Math.floor(days / 7))}\u00a0semaines`
    : `il y a ${String(Math.floor(days / 30))}\u00a0mois`;
}

/** The same, a day of the last week by its name: « lundi ». */
export function whenWords(at: string, now: Date, zone: string = readerZone()): string {
  const day = dayOf(at, zone);
  const days = daysFrom(day, dayOf(now, zone));
  return days > 1 && days < 7 ? WEEKDAY.format(new Date(`${day}T12:00:00Z`)) : sinceWords(at, now, zone);
}

/** « Arrivé hier », « arrivé il y a 4 jours » within a sentence. */
export function arrivedWords(at: string, now: Date, within = false, zone: string = readerZone()): string {
  return `${within ? 'arrivé' : 'Arrivé'} ${sinceWords(at, now, zone)}`;
}

/** Under his name: who has him, else since when he is here and whether somebody wrote to him. */
export function lineWords(
  fan: SilentFan,
  now: Date,
  zone: string = readerZone(),
): { readonly words: string; readonly mine: boolean } {
  if (fan.heldBy !== null)
    return fan.heldBy.you
      ? { words: 'Tu t’en occupes', mine: true }
      : { words: `${fan.heldBy.name ?? 'Quelqu’un'} s’en occupe`, mine: false };
  const arrived = arrivedWords(fan.subscribedAt, now, false, zone);
  return {
    words:
      fan.contactedAt === null ? arrived : `${arrived}, relancé ${whenWords(fan.contactedAt, now, zone)}`,
    mine: false,
  };
}

/** « 612 fans n’ont jamais écrit ». */
export function silentTitle(count: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(count)} ${count === 1 ? 'fan n’a' : 'fans n’ont'} jamais écrit`;
}

const COUNTS = ['', '', 'deux', 'trois'] as const;

/** What reached him, and that nobody wrote to him. */
export function welcomedWords(messages: number): string {
  if (messages === 0) return 'Personne ne lui a écrit.';
  const received =
    messages === 1 ? 'le message de bienvenue' : `les ${COUNTS[messages] ?? String(messages)} messages`;
  return `Il a reçu ${received}, personne ne lui a écrit.`;
}

/**
 * What the reading of the platform lets say: `ok`; `never`, nobody's subscribers were ever read; `stale`, not lately.
 * Of several creators, one that was read is enough: the others are named beside the list.
 */
export function readState(creators: SilentFans['creators']): SilentFans['creators'][number]['read'] {
  if (creators.length === 0) return 'never';
  if (creators.some((one) => one.read === 'ok')) return 'ok';
  return creators.some((one) => one.read === 'stale') ? 'stale' : 'never';
}

/** What the list does not say of anyone: the creators not read, then the subscribers it cannot tell. */
export function gapWords(
  creators: SilentFans['creators'],
  nameOf: (creatorId: string) => string | undefined,
): readonly string[] {
  const missing = creators.flatMap((one) =>
    one.read === 'ok' ? [] : [nameOf(one.creatorId) ?? 'une créatrice'],
  );
  const unknown = creators.reduce((sum, one) => sum + one.unknown, 0);
  return [
    ...(missing.length === 0 ? [] : [`Pas de réponse de Reveal pour ${missing.join(', ')}.`]),
    ...(unknown === 0
      ? []
      : [
          unknown === 1
            ? '1 autre abonné est arrivé avant Impera ou n’est pas encore lu : on ne sait pas s’il a écrit.'
            : `${new Intl.NumberFormat('fr-FR').format(unknown)} autres abonnés sont arrivés avant Impera ou ne sont pas encore lus : on ne sait pas s’ils ont écrit.`,
        ]),
  ];
}
