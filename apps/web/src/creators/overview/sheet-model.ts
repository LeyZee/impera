import type {
  ContentIdeaList,
  CreatorOverview,
  CreatorTodoCount,
  FanWaitingPage,
  Planning,
} from '@impera/contracts';

import type { PartState } from '../content/Part';
import type { CreatorSheet } from '../search';

import { requestOf } from './model';

import { since, waitOf } from '@/screens/fans/model';

/*
 * Her Aperçu (« ok maquette fiche », Charles, 12/12): how she is in five seconds, in words. Pure, so that the sheet only
 * lays it out and the tests read it without a browser. « Urgent » is kept for what leaves her fans without an answer.
 */

/** Where a line of « À toi » leads: a sheet of hers, a tile of « Pour creuser », or nowhere from here. */
export type ApercuPlace =
  | { readonly kind: 'sheet'; readonly sheet: CreatorSheet }
  | { readonly kind: 'dig'; readonly key: string }
  | null;

/** A line of « À toi »: what waits, why it matters, « Urgent » when her fans have nobody, and what settles it. */
export interface ApercuTodo {
  readonly key: string;
  readonly urgent: boolean;
  readonly title: string;
  readonly detail: string | null;
  readonly place: ApercuPlace;
  /** The words of its button, said when it is the first. */
  readonly gesture: string;
}

const plural = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

/** Her fans without an answer, as Messages counts them (`GET /v1/fans/waiting`), and since when the oldest waits. */
export interface ApercuFans {
  readonly unanswered: number;
  /** Among them, one whom nobody will answer: no agent, or the member who holds him is gone. */
  readonly forgotten: boolean;
  /** « 30 h »; null when the server does not say it. */
  readonly oldest: string | null;
}

export function apercuFans(
  page: FanWaitingPage | undefined,
  creatorId: string,
  now: Date,
): ApercuFans | null {
  if (page === undefined) return null;
  const unanswered = page.perCreator.find((one) => one.creatorId === creatorId)?.unanswered ?? 0;
  const hers = page.items.filter((item) => item.creatorId === creatorId && item.waitingSince !== null);
  const oldest = hers.map((item) => item.waitingSince ?? '').toSorted()[0];
  return {
    unanswered,
    forgotten: hers.some((item) => waitOf(item, now).tone === 'bad'),
    oldest: oldest === undefined ? null : since(oldest, now),
  };
}

/** What waits on her now, the urgent first: nothing when nothing does. */
export function apercuTodos({
  card,
  nobodyAnswers,
  count,
  fans,
  scripts,
  lyahWithoutScripts,
  noObjective,
  today,
}: {
  card: CreatorOverview | undefined;
  /** Neither Lyah nor anyone on shift answers her fans at this moment. */
  nobodyAnswers: boolean;
  count: CreatorTodoCount | undefined;
  fans: ApercuFans | null;
  /** Her scripts by where they stand; null while they are not read. */
  scripts: { readonly toCopy: number; readonly ready: number } | null;
  /** The server holds Lyah back for want of a script. */
  lyahWithoutScripts: boolean;
  /** The month is read, no objective is set, and the reader is the one who sets it. */
  noObjective: boolean;
  today: string;
}): readonly ApercuTodo[] {
  const lines: ApercuTodo[] = [];
  const to = (sheet: CreatorSheet): ApercuPlace => ({ kind: 'sheet', sheet });
  if ((card?.expiredSessions ?? []).length > 0)
    lines.push({
      key: 'session',
      urgent: card?.keyAnswers !== true,
      title: 'Session Reveal expirée',
      detail:
        card?.keyAnswers === true
          ? 'Tes réponses validées partent par la clé : reconnecte-la pour que Lyah reprenne'
          : 'Lyah n’envoie rien : reconnecte-la depuis l’extension',
      place: null,
      gesture: 'Reconnecter',
    });
  const grave = count?.grave ?? 0;
  if (fans !== null && fans.unanswered > 0)
    lines.push({
      key: 'fans',
      urgent: nobodyAnswers || fans.forgotten || grave > 0,
      title: plural(fans.unanswered, 'fan sans réponse', 'fans sans réponse'),
      detail: fans.oldest === null ? null : `Le premier attend depuis ${fans.oldest}`,
      place: to('fans'),
      gesture: 'Ouvrir ses fans',
    });
  else if (count !== undefined && count.todos > 0)
    // Nobody waits for an answer, and yet a draft or a hand-over does.
    lines.push({
      key: 'queue',
      urgent: grave > 0,
      title: plural(count.todos, 'conversation à traiter', 'conversations à traiter'),
      detail: 'Un brouillon à relire, ou un fan passé à un humain',
      place: to('fans'),
      gesture: 'Ouvrir ses fans',
    });
  const request = card?.requests == null ? null : requestOf(card.requests, today);
  if (request?.late === true)
    lines.push({
      key: 'requests',
      urgent: false,
      title: `${request.value} en retard`,
      detail: request.note,
      place: to('requests'),
      gesture: 'Voir la demande',
    });
  if (scripts !== null && scripts.toCopy > 0)
    lines.push({
      key: 'copy',
      urgent: false,
      title: `${plural(scripts.toCopy, 'script attend', 'scripts attendent')} pour Reveal`,
      detail: 'Lyah ne le propose qu’une fois dedans et activé',
      place: to('copy'),
      gesture: 'Voir',
    });
  else if (lyahWithoutScripts)
    lines.push({
      key: 'scripts',
      urgent: false,
      title: 'Aucun script prêt',
      detail: 'Lyah n’a rien à proposer',
      place: to('scripts'),
      gesture: 'Donner un script',
    });
  else if (scripts?.ready === 1)
    lines.push({
      key: 'scripts',
      urgent: false,
      title: 'Un seul script prêt',
      detail: 'Lyah n’aura bientôt rien d’autre à proposer',
      place: to('scripts'),
      gesture: 'Donner un script',
    });
  if (noObjective)
    lines.push({
      key: 'objective',
      urgent: false,
      title: 'Pas d’objectif ce mois-ci',
      detail: 'La courbe n’a pas de repère',
      place: { kind: 'dig', key: 'objective' },
      gesture: 'Fixer',
    });
  return lines.toSorted((a, b) => Number(b.urgent) - Number(a.urgent));
}

/** Who chats with her fans now and next, read in her planning. */
export function apercuShifts(
  planning: Pick<Planning, 'shifts' | 'members'> | undefined,
  now: Date,
): { readonly current: readonly ApercuShift[]; readonly next: ApercuShift | null } | null {
  if (planning === undefined) return null;
  const at = now.toISOString();
  const named = planning.shifts
    .map((shift) => ({
      memberId: shift.memberId,
      name: planning.members.find((member) => member.id === shift.memberId)?.displayName ?? 'Un chatteur',
      startsAt: new Date(shift.startsAt).toISOString(),
      endsAt: new Date(shift.endsAt).toISOString(),
      checkedInAt: shift.checkedInAt,
    }))
    .toSorted((a, b) => a.startsAt.localeCompare(b.startsAt));
  return {
    current: named.filter((shift) => shift.startsAt <= at && at < shift.endsAt),
    next: named.find((shift) => shift.startsAt > at) ?? null,
  };
}

export interface ApercuShift {
  readonly memberId: string;
  readonly name: string;
  readonly startsAt: string;
  readonly endsAt: string;
  /** When they said « Je prends mon poste »; null while they have not. */
  readonly checkedInAt: string | null;
}

/**
 * « Tout ce qu'on lui a demandé »: how many wait for her, amber once the first is late. The server counts those with
 * nothing dropped yet, so not « ouverte »: one she is shooting is open too, and listed under « En cours » (recette 24/12).
 */
export function requestsState(
  requests: CreatorOverview['requests'] | undefined,
  today: string,
): PartState | null {
  if (requests == null) return null;
  if (requests.open === 0) return { text: 'Rien en attente', warn: false };
  const late = requestOf(requests, today)?.late === true;
  return {
    text: `${String(requests.open)} en attente${late ? ', la première en retard' : ''}`,
    warn: late,
  };
}

/** « Ses idées du jour »: how many wait to be validated today. */
export function ideasSum(list: ContentIdeaList | undefined): PartState | null {
  if (list === undefined) return null;
  const proposed = list.items.filter((idea) => idea.state === 'proposed').length;
  return proposed === 0
    ? { text: 'Aucune à valider', warn: false }
    : { text: `${String(proposed)} à valider`, warn: true };
}
