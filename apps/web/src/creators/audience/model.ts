import type { AgentAudienceChoice, AgentAudienceView, FanEntrustment } from '@impera/contracts';

import { dayOf } from '@/scheduling/time';
import { readAtWords } from '@/screens/agenda/freshness';

/** Past this, the lists shown are said to be old, in amber: a fan may have changed list since. */
const OLD_MS = 24 * 3_600_000;
/** From this many newcomers, the owner is offered to start with a few. */
export const MANY = 60;

export const fansWords = (count: number): string =>
  `${count.toLocaleString('fr-FR')} fan${count > 1 ? 's' : ''}`;

export const choiceOf = (view: AgentAudienceView): AgentAudienceChoice => ({
  everyone: view.everyone,
  noList: view.noList.entrusted,
  listIds: view.lists.filter((list) => list.entrusted).map((list) => list.id),
});

/** Whether two choices entrust the same groups; the lists do not count under « Tout le monde ». */
export function sameChoice(a: AgentAudienceChoice, b: AgentAudienceChoice): boolean {
  if (a.everyone !== b.everyone) return false;
  if (a.everyone) return true;
  return (
    a.noList === b.noList &&
    a.listIds.length === b.listIds.length &&
    a.listIds.every((id) => b.listIds.includes(id))
  );
}

/** Her lists were never read, or none could be believed, and nothing was chosen without them: there is nothing to tick yet. */
export const neverRead = (view: AgentAudienceView): boolean => view.readAt === null;

/** Under « Avec qui elle parle » in the list of her settings. */
export function audienceWords(view: AgentAudienceView): string {
  const groups = view.lists.filter((list) => list.entrusted).length + (view.noList.entrusted ? 1 : 0);
  if (view.waiting !== null)
    return `${view.held.toLocaleString('fr-FR')} fans sur ${(view.held + view.waiting).toLocaleString('fr-FR')}`;
  if (view.everyone) return 'Tout le monde';
  if (neverRead(view)) return view.unmatched ? 'Listes à vérifier' : 'Listes jamais lues';
  if (groups === 0) return 'Personne pour l’instant';
  return `${String(groups)} groupe${groups > 1 ? 's' : ''}, ${fansWords(view.held)}`;
}

/** Ticked and not saved is said to come: nothing changed yet. */
export function headline(held: number, toCome = false): string {
  if (held === 0) return toCome ? 'Lyah ne s’occupera de personne' : 'Lyah ne s’occupe de personne';
  return `Lyah ${toCome ? 's’occupera' : 's’occupe'} de ${fansWords(held)}`;
}

/** Who stays with the chatters, under the headline. */
export function restWords(held: number, total: number, excluded: number): string {
  const rest = total - held;
  if (held > 0 && rest <= excluded) return rest === 0 ? 'Tous tes fans' : 'Tous, sauf ceux que tu as retirés';
  if (held === 0)
    return total === 0 ? 'Aucun fan connu pour l’instant' : 'Tous les fans restent aux chatteurs';
  return rest === 1
    ? 'L’autre reste aux chatteurs'
    : `Les ${rest.toLocaleString('fr-FR')} autres restent aux chatteurs`;
}

export const isOld = (readAt: string, now: Date): boolean => now.getTime() - Date.parse(readAt) > OLD_MS;

/** « lues à 14 h 10 » today, « lues hier à 9 h » otherwise, on her clock. */
export function readWords(readAt: string, zone: string, now: Date): string {
  return readAtWords(Date.parse(readAt), zone, dayOf(now, zone)).replace('aujourd’hui à', 'à');
}

const amount = (minor: number, sign: string): string =>
  `${(minor / 100).toLocaleString('fr-FR', {
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}\u00a0${sign}`;

/** What she sold to a group this month, per currency, never added up; `null` when nothing. */
export function soldWords(sold: { readonly EUR: number; readonly USD: number }): string | null {
  const parts = [
    ...(sold.EUR > 0 ? [amount(sold.EUR, '€')] : []),
    ...(sold.USD > 0 ? [amount(sold.USD, '$')] : []),
  ];
  return parts.length === 0 ? null : parts.join(' + ');
}

/** Why she answers this fan, or not, on his sheet. */
export function whyWords({ why, listName }: FanEntrustment): string {
  const list = listName === null ? 'ta liste' : `ta liste «\u00a0${listName}\u00a0»`;
  switch (why) {
    case 'everyone':
      return 'Oui, comme à tout le monde';
    case 'list':
      return `Oui, par ${list}`;
    case 'no_list':
      return 'Oui, il n’est dans aucune liste';
    case 'excluded':
      return 'Non, il est dans « Jamais avec eux »';
    case 'not_started':
      return 'Pas encore, elle commence par quelques-uns';
    case 'list_unticked':
      return `Non, ${list} n’est pas cochée`;
    case 'no_list_unticked':
      return 'Non, il n’est dans aucune de tes listes';
    case 'lists_unread':
      return 'Non, tes listes ne sont pas encore lues';
  }
}
