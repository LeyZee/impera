import type {
  CreatorId,
  FanListItem,
  LeaveRequestList,
  ShiftReport,
  ShiftReportList,
  ShiftSwapList,
  CreatorTodo,
} from '@impera/contracts';

import type { TodoItem } from '../todo';

import type { LaterHole } from './tonight';

import { amountText, awaitsDecision, hasGap } from '@/reports/model';
import { leaveDaysLine } from '@/scheduling/model';
import { clockAt, dayMonth, dayOf, daysFrom, longDay } from '@/scheduling/time';
import { shortWhen } from '@/screens/fans/model';

/*
 * What waits on a manager, in the words of the maquette of 21/12: « À toi », the fans, the reports. Pure, so that the
 * page only lays it out.
 */

/** Where a line of « À toi » leads; `messages` opens what the creators wrote, in place. */
export type WaitPlace =
  | { readonly kind: 'planning' }
  | { readonly kind: 'fan'; readonly conversationId: string; readonly creatorId: CreatorId }
  | { readonly kind: 'todo'; readonly item: TodoItem }
  | { readonly kind: 'messages' };

export interface Wait {
  readonly key: string;
  readonly urgent: boolean;
  readonly title: string;
  readonly detail: string | null;
  readonly place: WaitPlace;
}

/** How many lines « À toi » shows before « Et N autres ». */
export const WAITS_SHOWN = 4;

const lowerFirst = (text: string): string => text.charAt(0).toLocaleLowerCase('fr') + text.slice(1);

/** « lundi 21 décembre, 18 h »: which shift, without its year. */
const shiftWords = (startsAt: string, zone: string): string =>
  `${longDay(dayOf(startsAt, zone))}, ${clockAt(startsAt, zone)}`;

/**
 * « À toi », the urgent first, then what someone is waiting for, then what is ahead. A swap is its colleague's to
 * accept, never the agency's (ADR 0031): only one proposed to the manager is here. His own leave is decided by another.
 */
export function waitsOf({
  todos,
  grave,
  swaps,
  leaves,
  later,
  written,
  ownMemberId,
  zone,
}: {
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
  // The reports have a card of their own, just beside.
  const others = todos.filter((item) => !item.key.startsWith('reports'));
  const todo = (item: TodoItem): Wait => ({
    key: `todo-${item.key}`,
    urgent: item.tone === 'danger',
    title: item.title,
    detail: item.detail.length === 0 ? null : item.detail.join(' '),
    place: { kind: 'todo', item },
  });
  return [
    ...grave.map((one): Wait => ({
      key: `fan-${one.conversationId}`,
      urgent: true,
      title: one.title,
      detail: `${one.creatorName}, ${lowerFirst(one.why)}`,
      place: { kind: 'fan', conversationId: one.conversationId, creatorId: one.creatorId },
    })),
    ...others.filter((item) => item.tone === 'danger').map(todo),
    ...(ownMemberId === null ? [] : (swaps?.swapRequests ?? []))
      .filter((swap) => swap.status === 'proposed' && swap.targetMemberId === ownMemberId)
      .map((swap): Wait => ({
        key: `swap-${swap.id}`,
        urgent: false,
        title: 'Échange de shift à accepter',
        detail: `${nameOf(swap.requesterId)}, ${shiftWords(swap.shiftStartsAt, zone)}`,
        place: { kind: 'planning' },
      })),
    ...(leaves?.leaveRequests ?? [])
      .filter((leave) => leave.status === 'pending' && leave.memberId !== ownMemberId)
      .map((leave): Wait => ({
        key: `leave-${leave.id}`,
        urgent: false,
        title: 'Un congé à accepter',
        detail: `${nameOf(leave.memberId)}, ${lowerFirst(leaveDaysLine(leave))}`,
        place: { kind: 'planning' },
      })),
    ...later.map((hole): Wait => ({
      key: `later-${hole.creatorId}`,
      urgent: false,
      title: hole.title,
      detail: hole.detail,
      place: { kind: 'planning' },
    })),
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
            detail: 'le propriétaire répond, tu peux lire ici',
            place: { kind: 'messages' },
          } satisfies Wait,
        ]),
    ...others.filter((item) => item.tone !== 'danger').map(todo),
  ];
}

/** « Maya, jamais acheté », « Maya, dernier achat il y a 2 j ». */
export function fanDetail(creatorName: string, item: Pick<FanListItem, 'lastPaidAt'>, now: Date): string {
  if (item.lastPaidAt === null) return `${creatorName}, jamais acheté`;
  const when = shortWhen(item.lastPaidAt, now);
  return `${creatorName}, dernier achat ${when.startsWith('il') || when.startsWith('à') ? when : `le ${when}`}`;
}

export interface ReportRow {
  readonly report: ShiftReport;
  readonly name: string;
  /** « Lina, hier 18 h à 22 h ». */
  readonly when: string;
  readonly amount: string;
  /** What Reveal read, against it. */
  readonly against: string;
  /** Reveal reads another amount: it is settled in Équipe › Rapports, never validated from here. */
  readonly gap: boolean;
}

/** The reports the reader decides now, the oldest shift first. */
export function reportRows(list: ShiftReportList | undefined, now: Date, zone: string): readonly ReportRow[] {
  if (list === undefined) return [];
  const today = dayOf(now, zone);
  return list.reports
    .filter((report) => awaitsDecision(report, now))
    .map((report) => ({ report, shift: list.shifts.find((one) => one.id === report.shiftId) }))
    .toSorted((a, b) =>
      (a.shift?.startsAt ?? a.report.createdAt).localeCompare(b.shift?.startsAt ?? b.report.createdAt),
    )
    .map(({ report, shift }): ReportRow => {
      const creator = list.accounts.find((one) => one.id === report.platformAccountId)?.creatorName;
      const hours =
        shift === undefined
          ? null
          : `${dayText(dayOf(shift.startsAt, zone), today)}, ${clockAt(shift.startsAt, zone)} à ${clockAt(shift.endsAt, zone)}`;
      const { check, amount } = report;
      const read =
        check === null || check.state === 'unavailable' ? null : amountText(check.readMinor, amount.currency);
      return {
        report,
        name: list.members.find((one) => one.id === report.memberId)?.displayName ?? 'Un membre',
        when: [creator, hours].filter((word) => word != null).join(', '),
        amount: amountText(amount.amountMinor, amount.currency),
        against:
          read === null
            ? 'Reveal n’a rien lu'
            : check?.state === 'provisional'
              ? `Reveal en lit ${read} pour l’instant`
              : hasGap(report)
                ? `Reveal en lit ${read}`
                : 'Reveal dit pareil',
        gap: hasGap(report),
      };
    });
}

const dayText = (day: string, today: string): string => {
  const ago = daysFrom(day, today);
  return ago === 0 ? 'aujourd’hui' : ago === 1 ? 'hier' : dayMonth(day);
};
