import type {
  CreatorId,
  CreatorSummary,
  FanWaitingPage,
  LeaveRequestList,
  ShiftReport,
  ShiftReportList,
  ShiftSwapList,
  CreatorTodo,
} from '@impera/contracts';

import type { TodoItem } from '../todo';

import { holeWords, momentPhrase, type Hole, type LaterHole } from './tonight';

import { awaitsDecision, hasGap } from '@/reports/model';
import { leaveDaysLine } from '@/scheduling/model';
import { clockAt, dayOf, longDay } from '@/scheduling/time';
import { byUrgency, waitOf } from '@/screens/fans/model';

/*
 * What waits on a manager, the first in large (« ok maquette », 23/12): someone to find, the fans, the reports, then the
 * rest. Each fact once, as a gesture. Pure, so that the page only lays it out.
 */

/** Where a line of « À toi » leads; `messages` opens what the creators wrote, in place. */
export type WaitPlace =
  | { readonly kind: 'hole'; readonly hole: Hole }
  | { readonly kind: 'planning' }
  | { readonly kind: 'fans' }
  | { readonly kind: 'reports' }
  | { readonly kind: 'fan'; readonly conversationId: string; readonly creatorId: CreatorId }
  | { readonly kind: 'todo'; readonly item: TodoItem }
  | { readonly kind: 'messages' };

export interface Wait {
  readonly key: string;
  readonly urgent: boolean;
  readonly title: string;
  readonly detail: string | null;
  /** The words of its button when it is the first. */
  readonly gesture: string;
  readonly place: WaitPlace;
}

const lowerFirst = (text: string): string => text.charAt(0).toLocaleLowerCase('fr') + text.slice(1);

/** « lundi 21 décembre, 18 h »: which shift, without its year. */
const shiftWords = (startsAt: string, zone: string): string =>
  `${longDay(dayOf(startsAt, zone))}, ${clockAt(startsAt, zone)}`;

/** « Trouve quelqu’un pour cette nuit »: the hole under way, else the first ahead; one line for all of them. */
export function holeWait(holes: readonly Hole[], now: Date, zone: string): Wait | null {
  const [hole] = holes;
  return hole === undefined
    ? null
    : {
        key: 'hole',
        urgent: hole.now,
        title: `Trouve quelqu’un pour ${momentPhrase(hole.from, now, zone)}`,
        detail: holeWords(holes, zone),
        gesture: 'Voir qui est libre',
        place: { kind: 'hole', hole },
      };
}

/** « Réponds à 30 fans », as many as the menu counts; urgent as soon as one of them has nobody. */
export function fansWait(
  page: FanWaitingPage | undefined,
  creators: readonly Pick<CreatorSummary, 'id' | 'displayName'>[],
  now: Date,
): Wait | null {
  const count = page?.counts.unanswered ?? 0;
  if (page === undefined || count === 0) return null;
  const items = byUrgency(page.items, now).filter((item) => item.waitingSince !== null);
  const [longest] = items.toSorted((a, b) => (a.waitingSince ?? '').localeCompare(b.waitingSince ?? ''));
  const where = page.perCreator
    .filter((one) => one.unanswered > 0)
    .toSorted((a, b) => b.unanswered - a.unanswered)
    .flatMap((one) => {
      const name = creators.find((creator) => creator.id === one.creatorId)?.displayName;
      return name === undefined ? [] : [`${String(one.unanswered)} chez ${name}`];
    });
  return {
    key: 'fans',
    urgent: items.some((item) => waitOf(item, now).tone === 'bad'),
    title: count === 1 ? 'Réponds à un fan' : `Réponds à ${String(count)} fans`,
    detail:
      [
        where.length === 0 ? null : where.join(', '),
        longest === undefined
          ? null
          : `${count === 1 ? 'Il' : 'Le premier'} attend depuis ${waitOf(longest, now).text}`,
      ]
        .filter((word) => word !== null)
        .join('. ') || null,
    gesture: 'Ouvrir Messages',
    place: { kind: 'fans' },
  };
}

/** « Valide 8 rapports », and how many of them Reveal reads otherwise. */
export function reportsWait(list: ShiftReportList | undefined, now: Date): Wait | null {
  const mine = (list?.reports ?? []).filter((report) => awaitsDecision(report, now));
  if (mine.length === 0) return null;
  const gaps = mine.filter(hasGap).length;
  return {
    key: 'reports',
    urgent: false,
    title: mine.length === 1 ? 'Valide un rapport' : `Valide ${String(mine.length)} rapports`,
    detail:
      gaps === 0
        ? null
        : mine.length === 1
          ? 'Reveal lit un autre montant'
          : gaps === 1
            ? 'Un seul a un écart avec Reveal'
            : `${String(gaps)} ont un écart avec Reveal`,
    gesture: mine.length === 1 ? 'Lire le rapport' : 'Lire les rapports',
    place: { kind: 'reports' },
  };
}

/** The days ahead without anyone, one line for all her creators. */
function laterWait(later: readonly LaterHole[]): Wait | null {
  const [first] = later;
  if (first === undefined) return null;
  return {
    key: 'later',
    urgent: false,
    title: 'Remplis le planning',
    detail:
      later.length === 1
        ? `${first.title}, ${first.detail}`
        : later.length === 2
          ? later.map((one) => one.title).join(', ')
          : `${String(later.length)} créatrices sans personne ces jours-ci`,
    gesture: 'Ouvrir le planning',
    place: { kind: 'planning' },
  };
}

/**
 * « À toi », the urgent first, then what someone is waiting for, then what is ahead. A swap is its colleague's to
 * accept, never the agency's (ADR 0031): only one proposed to the manager is here. His own leave is decided by another.
 */
export function waitsOf({
  hole,
  fans,
  reports,
  todos,
  grave,
  swaps,
  leaves,
  later,
  written,
  ownMemberId,
  zone,
}: {
  hole: Wait | null;
  fans: Wait | null;
  reports: Wait | null;
  todos: readonly TodoItem[];
  /** The conversations a human must take now, the gravest first. */
  grave: readonly CreatorTodo[];
  swaps: ShiftSwapList | undefined;
  leaves: LeaveRequestList | undefined;
  later: readonly LaterHole[];
  /** How many messages her creators wrote to the agency. */
  written: number;
  ownMemberId: string | null;
  zone: string;
}): readonly Wait[] {
  const names = new Map(
    [...(swaps?.members ?? []), ...(leaves?.members ?? [])].map((one) => [one.id, one.displayName] as const),
  );
  const nameOf = (id: ShiftReport['memberId']): string => names.get(id) ?? 'Un membre';
  // The reports have their own line.
  const others = todos.filter((item) => !item.key.startsWith('reports'));
  const todo = (item: TodoItem): Wait => ({
    key: `todo-${item.key}`,
    urgent: item.tone === 'danger',
    title: item.title,
    detail: item.detail.length === 0 ? null : item.detail.join(' '),
    gesture: 'Ouvrir',
    place: { kind: 'todo', item },
  });
  const one = (wait: Wait | null, urgent?: boolean): readonly Wait[] =>
    wait === null || (urgent !== undefined && wait.urgent !== urgent) ? [] : [wait];
  return [
    ...grave.map((fan): Wait => ({
      key: `fan-${fan.conversationId}`,
      urgent: true,
      title: fan.title,
      detail: `${fan.creatorName}, ${lowerFirst(fan.why)}`,
      gesture: 'Voir la conversation',
      place: { kind: 'fan', conversationId: fan.conversationId, creatorId: fan.creatorId },
    })),
    ...one(hole, true),
    ...one(fans, true),
    ...others.filter((item) => item.tone === 'danger').map(todo),
    ...one(hole, false),
    ...one(fans, false),
    ...(ownMemberId === null ? [] : (swaps?.swapRequests ?? []))
      .filter((swap) => swap.status === 'proposed' && swap.targetMemberId === ownMemberId)
      .map((swap): Wait => ({
        key: `swap-${swap.id}`,
        urgent: false,
        title: 'Échange de shift à accepter',
        detail: `${nameOf(swap.requesterId)}, ${shiftWords(swap.shiftStartsAt, zone)}`,
        gesture: 'Répondre',
        place: { kind: 'planning' },
      })),
    ...(leaves?.leaveRequests ?? [])
      .filter((leave) => leave.status === 'pending' && leave.memberId !== ownMemberId)
      .map((leave): Wait => ({
        key: `leave-${leave.id}`,
        urgent: false,
        title: 'Un congé à accepter',
        detail: `${nameOf(leave.memberId)}, ${lowerFirst(leaveDaysLine(leave))}`,
        gesture: 'Répondre',
        place: { kind: 'planning' },
      })),
    ...one(reports),
    ...one(laterWait(later)),
    ...(written === 0
      ? []
      : [
          {
            key: 'messages',
            urgent: false,
            title:
              written === 1
                ? 'Une créatrice t’a écrit'
                : `Tes créatrices t’ont écrit ${String(written)} fois`,
            detail: 'Le propriétaire répond, tu peux lire ici',
            gesture: 'Lire',
            place: { kind: 'messages' },
          } satisfies Wait,
        ]),
    ...others.filter((item) => item.tone !== 'danger').map(todo),
  ];
}
