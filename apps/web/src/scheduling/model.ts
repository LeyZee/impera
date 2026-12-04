import type {
  LeaveRequest,
  LeaveRequestStatus,
  Me,
  MyShift,
  MyShifts,
  Planning,
  PlanningAccount,
  PlanningAway,
  PlanningConflict,
  PlanningMember,
  PlanningWithoutAccess,
  Platform,
  Shift,
  SchedulingSettings,
  ShiftSlot,
  ShiftSwapRequest,
  ShiftSwapStatus,
  ShiftTemplate,
  TeamMemberStatus,
} from '@impera/contracts';
import { seatsOf, slotWindowsOf } from '@impera/contracts';

import type { SchedulingRefusalCode } from './api';
import {
  clockOf,
  dayMonth,
  dayOf,
  daysFrom,
  lengthOf,
  minuteOf,
  rangeAt,
  shortDay,
  zonedInstant,
} from './time';

/**
 * The planning without React (EQ-02): where each shift sits in a week, what a conflict says, and where the member is
 * in their day (Aujourd'hui, Suivi). The server decides who is on shift; this only reads what it sent.
 */

/** What each refusal says, in the words of the screens (contracts `SCHEDULING_ERROR_CODES`). */
export const ERROR_MESSAGES: Readonly<Record<SchedulingRefusalCode, string>> = {
  shift_not_found: 'Ce shift n’existe plus : le planning est relu.',
  shift_template_not_found: 'Ce modèle de shift n’existe plus : le planning est relu.',
  member_not_found: 'Ce membre n’existe plus.',
  creator_not_found: 'Cette créatrice n’existe plus.',
  creator_archived_conflict: 'Cette créatrice est archivée : on ne la planifie plus. Le planning est relu.',
  platform_account_not_found: 'Ce compte n’est pas celui de cette créatrice.',
  member_left_conflict: 'Seul un membre actif reçoit un shift.',
  member_creator_conflict: 'Ce membre ne travaille pas sur cette créatrice.',
  member_not_joined_conflict:
    'Ce membre n’est pas encore arrivé ce jour-là : place-le à partir de son arrivée.',
  shift_member_conflict: 'Ce membre est déjà sur un autre shift à ces heures.',
  shift_account_conflict: 'Ce compte a déjà quelqu’un à ces heures.',
  shift_ended_conflict: 'Ce shift est fini, ou finirait avant maintenant : il ne change plus.',
  shift_started_conflict: 'Ce shift a commencé : tu peux seulement le finir plus tôt ou l’arrêter.',
  shift_check_in_early_conflict:
    'Ton poste n’est pas encore ouvert : il s’ouvre un peu avant le début du shift.',
  shift_check_in_feedback_due_conflict:
    'Fais d’abord le retour de ton shift précédent : 30 secondes, puis ton poste s’ouvre.',
  shift_range_invalid: 'Ces heures ne vont pas : la fin vient après le début, et un shift dure 24 h au plus.',
  planning_range_invalid: 'Cette période ne se lit pas d’un coup.',
  shift_template_date_invalid: 'Un modèle de shift commence aujourd’hui au plus tôt.',
  member_on_leave_conflict: 'Ce membre est en congé à ces heures.',
  leave_request_not_found: 'Cette demande de congé n’existe plus : la liste est relue.',
  leave_request_conflict: 'Cette demande de congé a déjà été envoyée autrement : la liste est relue.',
  leave_overlap_conflict: 'Un autre congé couvre déjà une partie de ces jours.',
  leave_decided_conflict: 'Cette demande de congé a déjà eu sa réponse : la liste est relue.',
  leave_shifts_conflict:
    'Des shifts tombent encore pendant ce congé : donne-les à quelqu’un d’autre ou annule-les d’abord.',
  leave_own_decision_forbidden: 'Ton propre congé est validé par quelqu’un d’autre.',
  leave_date_invalid: 'Un congé commence aujourd’hui au plus tôt.',
  availability_conflict: 'Ces dispos ont déjà été enregistrées autrement : elles sont relues.',
  shift_swap_not_found: 'Cet échange n’existe plus : la liste est relue.',
  shift_swap_conflict: 'Cet échange a déjà été proposé autrement : la liste est relue.',
  shift_swap_open_conflict: 'Tu as déjà proposé cet échange : il attend sa réponse.',
  shift_swap_answered_conflict: 'Cet échange a déjà eu sa réponse : la liste est relue.',
  shift_swap_lapsed_conflict:
    'Cet échange ne tient plus : un des shifts a commencé, a été annulé ou a changé de mains.',
  shift_swap_revert_conflict:
    'Cet échange ne revient plus en arrière : un des shifts a commencé ou a changé de mains.',
  shift_swap_self_invalid: 'Un échange se fait avec un collègue.',
  calendar_link_forbidden: 'Le lien de calendrier est réservé aux membres de l’équipe.',
  calendar_feed_not_found: 'Ce lien de calendrier n’est plus valable.',
  calendar_link_not_found: 'Ton lien de calendrier n’est plus en service : crée-le de nouveau.',
  slot_version_not_found: 'Ce réglage des créneaux n’existe plus : la liste est relue.',
  slot_version_conflict:
    'Un autre réglage des créneaux prend déjà effet à cet instant : retire-le ou choisis un autre lundi.',
  slot_version_effective_conflict: 'Ce réglage des créneaux a déjà pris effet : il ne se retire plus.',
  slot_version_date_invalid:
    'Choisis un lundi à venir, ou tout de suite : un réglage des créneaux ne prend jamais effet dans le passé.',
  role_forbidden: 'Ton accès au planning a changé. Recharge la page.',
  request_invalid: 'Ces valeurs ne vont pas : vérifie les heures et le jour.',
};

/**
 * The refusals that say « la liste est relue » or « le planning est relu »: what the screen showed has changed, so it
 * reads everything again. A swap that lapsed is one of them, an ordinary outcome: a proposal stays `proposed` on screen
 * until the quarter-hour job passes.
 */
export const READ_AGAIN: ReadonlySet<SchedulingRefusalCode> = new Set<SchedulingRefusalCode>([
  'shift_not_found',
  'shift_template_not_found',
  'creator_archived_conflict',
  'leave_request_not_found',
  'leave_request_conflict',
  'leave_decided_conflict',
  'availability_conflict',
  'shift_swap_not_found',
  'shift_swap_conflict',
  'shift_swap_answered_conflict',
  'shift_swap_lapsed_conflict',
  'shift_swap_revert_conflict',
]);

/** A pill's tone: green when it holds, quiet while it waits, faint once over (team.css `tm-status--*`). */
export type Tone = 'ok' | 'away' | 'gone';

export const LEAVE_STATUS: Readonly<Record<LeaveRequestStatus, { label: string; tone: Tone }>> = {
  pending: { label: 'En attente', tone: 'away' },
  approved: { label: 'Validé', tone: 'ok' },
  refused: { label: 'Refusé', tone: 'gone' },
  withdrawn: { label: 'Retiré', tone: 'gone' },
  cancelled: { label: 'Annulé', tone: 'gone' },
};

/**
 * « Le mar. 4 nov. », « Du lun. 3 au mer. 5 nov. ». Given the reader's year (`YYYY`), a day of another year says its
 * year: « 1/12 » typed on 4 December reads 1 December of next year, never this week (recette 04/12, L03-04).
 */
export function leaveDaysLine(leave: Pick<LeaveRequest, 'firstDay' | 'lastDay'>, thisYear?: string): string {
  const yearOf = (day: string): string => day.slice(0, 4);
  const withYear = (day: string, said: boolean): string =>
    said ? `${dayMonth(day)} ${yearOf(day)}` : dayMonth(day);
  const lastSays = thisYear !== undefined && yearOf(leave.lastDay) !== thisYear;
  if (leave.firstDay === leave.lastDay) return `Le ${withYear(leave.firstDay, lastSays)}`;
  const firstSays = thisYear !== undefined && yearOf(leave.firstDay) !== yearOf(leave.lastDay);
  return `Du ${withYear(leave.firstDay, firstSays)} au ${withYear(leave.lastDay, lastSays || firstSays)}`;
}

/** « 1 jour », « 3 jours ». */
export function leaveLength(leave: Pick<LeaveRequest, 'firstDay' | 'lastDay'>): string {
  const days = daysFrom(leave.firstDay, leave.lastDay) + 1;
  return days === 1 ? '1 jour' : `${String(days)} jours`;
}

/**
 * What a leave's approval found in its way, once the planning of the leave says when: « Un shift de Théo tombe encore
 * pendant ce congé, le mar. 4 nov. : … », « 3 shifts de Théo tombent encore pendant ce congé, entre le mar. 4 et le
 * mer. 12 nov. : … ». Without `days` (not read yet, or not readable), the line says no day.
 */
export function inTheWayLine(name: string, count: number, days: readonly string[]): string {
  const sorted = [...days].sort();
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const when =
    first === undefined || last === undefined
      ? ''
      : first === last
        ? `, le ${dayMonth(first)}`
        : `, entre le ${dayMonth(first)} et le ${dayMonth(last)}`;
  return count === 1
    ? `Un shift de ${name} tombe encore pendant ce congé${when} : donne-le à quelqu’un d’autre ou annule-le d’abord.`
    : `${String(count)} shifts de ${name} tombent encore pendant ce congé${when} : donne-les à quelqu’un d’autre ou annule-les d’abord.`;
}

/** The leave still covers time ahead: an approved leave can be cancelled until its end, a request withdrawn. */
export const leaveAhead = (leave: Pick<LeaveRequest, 'endsAt'>, now: Date): boolean =>
  new Date(leave.endsAt).getTime() > now.getTime();

/** « jeu. 30 oct. · 23 h – 5 h · Nora Vidal »: one shift of a swap, from what the swap noted. */
export function swapShiftLine(
  startsAt: string,
  endsAt: string,
  creatorName: string | undefined,
  timeZone: string,
): string {
  const when = `${dayMonth(dayOf(startsAt, timeZone))} · ${rangeAt(startsAt, endsAt, timeZone)}`;
  return creatorName === undefined ? when : `${when} · ${creatorName}`;
}

/** Who reads a swap: the one who proposed it, the colleague asked, or the owner or a manager. */
export type SwapSide = 'requester' | 'target' | 'agency';

export interface SwapView {
  readonly title: string;
  /** The shift offered, and with an exchange the one that comes back, each with what it is to the reader. */
  readonly lines: readonly { readonly label: string; readonly text: string }[];
  readonly status: { readonly label: string; readonly tone: Tone };
}

const SWAP_TONES: Readonly<Record<ShiftSwapStatus, Tone>> = {
  proposed: 'away',
  accepted: 'ok',
  declined: 'gone',
  withdrawn: 'gone',
  lapsed: 'gone',
  reverted: 'gone',
};

/**
 * A swap in the words of its reader (ADR 0031). A withdrawal by the agency is said as such, never by whom; a swap that
 * lapsed says why in general terms, since the shift that moved may not be the reader's.
 */
export function swapViewOf(
  swap: ShiftSwapRequest,
  side: SwapSide,
  names: { readonly member: (id: string) => string; readonly creator: (id: string) => string | undefined },
  timeZone: string,
): SwapView {
  const requester = names.member(swap.requesterId);
  const target = names.member(swap.targetMemberId);
  const exchange = swap.targetShiftStartsAt !== null && swap.targetShiftEndsAt !== null;
  const offered = swapShiftLine(
    swap.shiftStartsAt,
    swap.shiftEndsAt,
    names.creator(swap.creatorId),
    timeZone,
  );
  const back =
    swap.targetShiftStartsAt === null || swap.targetShiftEndsAt === null
      ? null
      : swapShiftLine(
          swap.targetShiftStartsAt,
          swap.targetShiftEndsAt,
          swap.targetCreatorId === null ? undefined : names.creator(swap.targetCreatorId),
          timeZone,
        );
  const title =
    side === 'requester'
      ? exchange
        ? `Échange avec ${target}`
        : `Ton shift pour ${target}`
      : side === 'target'
        ? exchange
          ? `${requester} te propose un échange`
          : `${requester} te propose son shift`
        : exchange
          ? `Échange entre ${requester} et ${target}`
          : `${requester} donne son shift à ${target}`;
  const labels = swapLabels(swap.status, side, requester, target);
  return {
    title,
    lines: [
      { label: labels.offered, text: offered },
      ...(back === null ? [] : [{ label: labels.back, text: back }]),
    ],
    status: { label: swapStatusLabel(swap, side, requester, target), tone: SWAP_TONES[swap.status] },
  };
}

/**
 * The words before each shift of a swap. They follow its status: a proposal speaks in the conditional, an accepted
 * swap in the past (the shift offered is no longer the requester's), and any other end names the shifts as proposed.
 */
function swapLabels(
  status: ShiftSwapStatus,
  side: SwapSide,
  requester: string,
  target: string,
): { readonly offered: string; readonly back: string } {
  if (side === 'agency') return { offered: `Shift de ${requester}`, back: `Shift de ${target}` };
  if (status === 'proposed') {
    return side === 'requester'
      ? { offered: 'Ton shift', back: `Celui de ${target}` }
      : { offered: 'Tu prendrais', back: 'Tu lui donnerais' };
  }
  if (status === 'accepted') {
    return side === 'requester'
      ? { offered: 'Tu as donné', back: 'Tu as reçu' }
      : { offered: 'Tu as pris', back: 'Tu lui as donné' };
  }
  return { offered: 'Proposé', back: 'En retour' };
}

function swapStatusLabel(swap: ShiftSwapRequest, side: SwapSide, requester: string, target: string): string {
  switch (swap.status) {
    case 'proposed':
      return side === 'target' ? 'À toi de répondre' : `En attente de ${target}`;
    case 'accepted':
      return side === 'target' ? 'Tu as accepté' : `Accepté par ${target}`;
    case 'declined':
      return side === 'target' ? 'Tu as refusé' : `Refusé par ${target}`;
    case 'withdrawn':
      if (swap.withdrawnByAgency) return 'Retiré par l’agence';
      return side === 'requester' ? 'Tu l’as retiré' : `Retiré par ${requester}`;
    case 'lapsed':
      return 'Tombé : un des shifts a changé entre-temps';
    case 'reverted':
      return 'Annulé par l’agence';
  }
}

/**
 * Where a refusal comes from in a swap: a proposal, the acceptance of a shift given (`take`, nothing comes back to the
 * requester), or the acceptance of an exchange (`exchange`, where both members receive a shift).
 */
export type SwapStep = 'propose' | 'take' | 'exchange';

/**
 * What a refusal says in a swap, where the general words would mislead: a colleague busy elsewhere is never named by
 * their shift (ADR 0031), and the leave of someone else is never said. When an exchange is accepted, the shift or the
 * leave in the way may be either member's, so the words blame neither.
 */
export function swapRefusalText(
  code: SchedulingRefusalCode,
  step: SwapStep,
  colleague: string,
  shiftId: string | null,
): string {
  if (code === 'shift_member_conflict') {
    if (step === 'exchange')
      return 'L’un de vous deux est déjà sur un autre shift à ces heures : l’échange ne peut pas se faire.';
    if (step === 'take') return 'Tu es déjà sur un autre shift à ces heures : tu ne peux pas le prendre.';
    return shiftId === null
      ? `${colleague} est déjà sur un autre shift à ces heures.`
      : 'Le shift rendu tombe sur un autre de tes shifts.';
  }
  if (code === 'member_on_leave_conflict') {
    if (step === 'exchange') return 'Un congé tombe sur ces heures : l’échange ne peut pas se faire.';
    if (step === 'take') return 'Tu es en congé à ces heures : tu ne peux pas le prendre.';
    return 'Tu es en congé quand tombe le shift rendu.';
  }
  if (code === 'member_left_conflict') return `${colleague} ne peut plus recevoir de shift.`;
  return ERROR_MESSAGES[code];
}

const PLATFORMS: Readonly<Record<Platform, string>> = {
  reveal: 'Reveal',
  onlyfans: 'OnlyFans',
  instagram: 'Instagram',
  impera: 'Impera',
};

export const platformName = (platform: Platform): string => PLATFORMS[platform];

/** « @nora sur Reveal ». */
export const accountLine = (account: { readonly platform: Platform; readonly handle: string }): string =>
  `@${account.handle} sur ${platformName(account.platform)}`;

export type Phase = 'later' | 'live' | 'past';

/** Where a shift is in time: to come, under way, or over. */
export function phaseOf(shift: Pick<Shift, 'startsAt' | 'endsAt'>, now: Date): Phase {
  const at = now.getTime();
  if (new Date(shift.endsAt).getTime() <= at) return 'past';
  return new Date(shift.startsAt).getTime() <= at ? 'live' : 'later';
}

/** « reste 3 h 40 »: what is left of a shift under way, never less than a minute (CR-12, Charles 02/11 17h56). */
export const leftOf = (shift: Pick<Shift, 'endsAt'>, now: Date): string =>
  `reste ${lengthOf(Math.max(60_000, new Date(shift.endsAt).getTime() - now.getTime()))}`;

/**
 * A shift under way that its member has not taken (recette MAN-02): planned is not on post. How long since it started,
 * never less than a minute; `null` when it is not under way, or he took his post.
 */
export function lateCheckIn(
  shift: Pick<Shift, 'startsAt' | 'endsAt' | 'checkedInAt'>,
  now: Date,
): number | null {
  if (shift.checkedInAt !== null || phaseOf(shift, now) !== 'live') return null;
  return Math.max(60_000, now.getTime() - new Date(shift.startsAt).getTime());
}

/** « prévu, pas encore en poste depuis 12 min », said where « en poste » would be. */
export const lateWords = (lateMs: number): string => `prévu, pas encore en poste depuis ${lengthOf(lateMs)}`;

/** A shift in one day of the grid. */
export interface Chip {
  readonly shift: Shift;
  readonly member: PlanningMember | null;
  /** It started on an earlier day of the range, before this one. */
  readonly continued: boolean;
  /** It ends on a later day: a night shift. */
  readonly overnight: boolean;
}

export interface GridRow {
  readonly account: PlanningAccount;
  /** Each day of the range, in order, with its shifts by start. */
  readonly days: ReadonlyMap<string, readonly Chip[]>;
}

/**
 * The week as rows of accounts and columns of days, read in `timeZone`. A shift sits on the day it starts; one that
 * started before the range sits on its first day, marked as continued, so a Sunday night shows on Monday morning.
 */
export function gridOf(planning: Planning, days: readonly string[], timeZone: string): GridRow[] {
  const first = days[0];
  const members = new Map(planning.members.map((member) => [member.id, member]));
  // The accounts one plans first, an archived creator's history after them (ADR 0071 § 2), each by name.
  const accounts = [...planning.accounts].sort(
    (a, b) =>
      Number(a.archived) - Number(b.archived) ||
      a.creatorName.localeCompare(b.creatorName, 'fr') ||
      a.handle.localeCompare(b.handle, 'fr'),
  );
  const shifts = [...planning.shifts].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return accounts.map((account) => {
    const cells = new Map<string, Chip[]>(days.map((day) => [day, []]));
    for (const shift of shifts) {
      if (shift.platformAccountId !== account.id) continue;
      const startDay = dayOf(shift.startsAt, timeZone);
      // An end at midnight sharp belongs to the day before: 18 h – 0 h is one day's shift.
      const endDay = dayOf(new Date(new Date(shift.endsAt).getTime() - 60_000), timeZone);
      const continued = first !== undefined && startDay < first;
      const day = continued ? first : startDay;
      cells.get(day)?.push({
        shift,
        member: members.get(shift.memberId) ?? null,
        continued,
        overnight: endDay > day,
      });
    }
    return { account, days: cells };
  });
}

/** Past this many créneaux a day (slots under four hours), the cells stack their shifts instead of lining them up. */
export const LINED_SLOTS_MAX = 6;

/** A shift on one créneau, drawn on each it touches (ADR 0049 § 1). */
export interface SlotChip extends Chip {
  /** It began in an earlier créneau: its hours come after « … ». */
  readonly earlier: boolean;
  /**
   * An earlier créneau of the same day column draws it already: this one is a copy, read and reached there. A copy
   * whose first créneau is on another day is not one, since a phone shows a single day.
   */
  readonly carried: boolean;
}

/** One créneau of one day on one account (EQ-01): the shifts on it, and what of it is left to fill. */
export interface SlotCell {
  readonly slot: ShiftSlot;
  /** Its first and last instants, read at the agency's: a créneau over a change of time is an hour shorter or longer. */
  readonly from: Date;
  readonly to: Date;
  readonly chips: readonly SlotChip[];
  /** A shift of the account overlaps it, whether it starts in it or earlier (a long shift covers the next one). */
  readonly covered: boolean;
  /** The chatters the account wants at once on it (ADR 0049 § 2): 1, or 2 where its version says so. */
  readonly seats: 1 | 2;
  /**
   * The first stretch of it still ahead with fewer shifts than `seats`, from now at the minute for the créneau under
   * way; `null` when nothing of it is left to fill. A shift stopped under way, or a short one, leaves one. `now` when it
   * begins at the present minute of the créneau under way: said « maintenant », not « 20 h 01 » (recette #564).
   */
  readonly open: { readonly from: Date; readonly to: Date; readonly now: boolean } | null;
  /**
   * The places to fill, as the server's `slotsToFill` counts them: `seats` less the fewest shifts at once over what is
   * left of it; 0 when `open` is `null`. One that wants two with a chatter on all of it counts one (« + 2e chatteur »).
   */
  readonly places: number;
}

/**
 * The days of one account cut into the agency's créneaux, so that one créneau sits at the same height all week and a
 * stretch with nobody shows. A day of créneaux begins at the first one: a shift sits on every créneau it touches,
 * its own hours kept (ADR 0049 § 1, a shift across two créneaux is drawn on both), so one at 2 h belongs to the night
 * before when the créneaux begin at 5 h. One outside the week's créneaux goes to the first or the last. `null` when
 * the créneaux are too many to line up.
 */
export function slotRowOf(
  row: GridRow,
  shifts: readonly Pick<Shift, 'startsAt' | 'endsAt'>[],
  days: readonly string[],
  settings: Pick<SchedulingSettings, 'timeZone' | 'versions'>,
  now: Date,
): ReadonlyMap<string, readonly SlotCell[]> | null {
  if (settings.versions.some((version) => version.slots.length > LINED_SLOTS_MAX)) return null;
  const zone = settings.timeZone;
  // Both ends are wall-clock minutes of the agency, each day cut by the version in force (ADR 0049 § 1), so the
  // créneaux of a week follow each other without a gap.
  const windows = slotWindowsOf(settings.versions, days, (day, minute) => zonedInstant(day, minute, zone));
  const placed = windows.map((): SlotChip[] => []);
  for (const chips of row.days.values()) {
    for (const chip of chips) {
      const start = new Date(chip.shift.startsAt).getTime();
      const end = new Date(chip.shift.endsAt).getTime();
      const touched = windows.flatMap((window, index) =>
        window.from.getTime() < end && window.to.getTime() > start ? [index] : [],
      );
      const at =
        touched.length > 0 ? touched : [start < (windows[0]?.from.getTime() ?? 0) ? 0 : windows.length - 1];
      // The first créneau it is on carries its name, even for a shift begun before the week (Sunday night on Monday),
      // and so does the first of each later day: Tuesday 23 h – Wednesday 5 h is read on Wednesday too.
      const first = at[0] ?? 0;
      for (const index of at) {
        const earlier = index !== first;
        const sameDay = windows[index]?.day === windows[first]?.day;
        placed[index]?.push({ ...chip, earlier, carried: earlier && sameDay });
      }
    }
  }
  const spans = shifts
    .map((shift) => ({ from: new Date(shift.startsAt).getTime(), to: new Date(shift.endsAt).getTime() }))
    .sort((a, b) => a.from - b.from);
  const ahead = Math.ceil(now.getTime() / 60_000) * 60_000;
  const cells = windows.map((window, index): SlotCell => {
    const from = window.from.getTime();
    const to = window.to.getTime();
    const seats = seatsOf(window.version, window.rank, row.account.id);
    // An archived creator's account is there for its history (ADR 0071 § 2): nothing of it is to fill.
    const { open: short, fewest } = row.account.archived
      ? { open: null, fewest: seats }
      : shortIn(Math.max(from, ahead), to, spans, seats);
    const open = short === null ? null : { ...short, now: ahead > from && short.from.getTime() === ahead };
    return {
      slot: window.slot,
      from: window.from,
      to: window.to,
      chips: placed[index] ?? [],
      covered: spans.some((span) => span.from < to && span.to > from),
      seats,
      open,
      places: open === null ? 0 : seats - fewest,
    };
  });
  return new Map(days.map((day) => [day, cells.filter((_, index) => windows[index]?.day === day)]));
}

/**
 * Over [from, to), the first stretch with fewer spans at once than `seats` (`null` when there is none, or nothing is
 * left of it), and the fewest spans at once. Each span is one shift: two that overlap hold two places (ADR 0049 § 2).
 */
function shortIn(
  from: number,
  to: number,
  spans: readonly { readonly from: number; readonly to: number }[],
  seats: number,
): { open: { from: Date; to: Date } | null; fewest: number } {
  if (to <= from) return { open: null, fewest: seats };
  const inside = spans.filter((span) => span.from < to && span.to > from);
  const cuts = [
    ...new Set([
      from,
      to,
      ...inside.flatMap((span) => [span.from, span.to]).filter((at) => at > from && at < to),
    ]),
  ].sort((a, b) => a - b);
  let fewest = Number.POSITIVE_INFINITY;
  let open: { from: number; to: number } | null = null;
  let done = false;
  for (let index = 0; index + 1 < cuts.length; index += 1) {
    const start = cuts[index] ?? from;
    const end = cuts[index + 1] ?? to;
    const depth = inside.filter((span) => span.from <= start && start < span.to).length;
    fewest = Math.min(fewest, depth);
    if (depth < seats && !done) {
      if (open === null) open = { from: start, to: end };
      else if (open.to === start) open.to = end;
      else done = true;
    } else if (open !== null) done = true;
  }
  return {
    open: open === null ? null : { from: new Date(open.from), to: new Date(open.to) },
    fewest: fewest === Number.POSITIVE_INFINITY ? 0 : fewest,
  };
}

/** « Lun. 26 · 23 h – 5 h · Théo est déjà sur un autre shift »: one occurrence a template could not place. */
export interface ConflictLine {
  readonly key: string;
  readonly when: string;
  readonly what: string;
  /** The account is left with nobody (on leave, busy elsewhere), or it already has someone: a double, not a gap. */
  readonly toFill: boolean;
  /** The shift in the way, to open it; none when the member is on leave (ADR 0031). */
  readonly shiftId: string | null;
  /** A shift to fill, when the member is on leave: its account and hours at the agency's, and who is away. */
  readonly fill: Fill | null;
}

/** What « Pourvoir » opens the new-shift panel on: the account, the day and hours of the agency, who is away. */
export interface Fill {
  readonly accountId: string;
  readonly day: string;
  readonly startMinute: number;
  readonly endMinute: number;
  readonly awayMemberId: string;
  readonly awayName: string;
}

export function conflictLines(
  conflicts: readonly PlanningConflict[],
  templates: readonly ShiftTemplate[],
  planning: Planning,
  timeZone: string,
): ConflictLine[] {
  const members = new Map(planning.members.map((member) => [member.id, member.displayName]));
  const accounts = new Map(planning.accounts.map((account) => [account.id, account]));
  return [...conflicts]
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map((conflict) => {
      const template = templates.find((one) => one.id === conflict.templateId);
      const who = template === undefined ? undefined : members.get(template.memberId);
      const account = template === undefined ? undefined : accounts.get(template.platformAccountId);
      const where = account === undefined ? '' : ` · ${account.creatorName}`;
      const what = whatOf(conflict, who, account);
      const agency = planning.settings.timeZone;
      return {
        key: `${conflict.templateId}-${conflict.startsAt}`,
        when: `${shortDay(dayOf(conflict.startsAt, timeZone))} · ${rangeAt(conflict.startsAt, conflict.endsAt, timeZone)}${where}`,
        what: what.charAt(0).toUpperCase() + what.slice(1),
        toFill: conflict.reason !== 'account_taken',
        shiftId: conflict.reason === 'member_on_leave' ? null : conflict.shiftId,
        fill:
          conflict.reason !== 'member_on_leave' || template === undefined
            ? null
            : {
                accountId: template.platformAccountId,
                day: dayOf(conflict.startsAt, agency),
                startMinute: minuteOf(conflict.startsAt, agency),
                endMinute: minuteOf(conflict.endsAt, agency),
                awayMemberId: template.memberId,
                awayName: who ?? 'Son membre',
              },
      };
    });
}

/**
 * The title over the template lines: only an account left with nobody is « à pourvoir »; one that already has someone
 * is a double to sort out (« 1 shift à pourvoir · 1 en double »).
 */
export function conflictTitle(lines: readonly Pick<ConflictLine, 'toFill'>[]): string {
  const fill = lines.filter((line) => line.toFill).length;
  const double = lines.length - fill;
  const shifts = (count: number): string => (count === 1 ? '1 shift' : `${String(count)} shifts`);
  return [
    fill === 0 ? null : `${shifts(fill)} à pourvoir`,
    double === 0 ? null : fill === 0 ? `${shifts(double)} en double` : `${String(double)} en double`,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

function whatOf(
  conflict: PlanningConflict,
  who: string | undefined,
  account: PlanningAccount | undefined,
): string {
  switch (conflict.reason) {
    case 'member_busy':
      return `${who ?? 'Son membre'} est déjà sur un autre shift`;
    case 'account_taken':
      return `le compte${account === undefined ? '' : ` @${account.handle}`} a déjà quelqu’un`;
    case 'member_on_leave':
      return `${who ?? 'Son membre'} est en congé`;
  }
}

/** « Chaque mardi, 23 h – 5 h ». */
export function templateLine(template: Pick<ShiftTemplate, 'weekday' | 'startMinute' | 'endMinute'>): string {
  const day = WEEKDAYS[template.weekday - 1] ?? '';
  return `Chaque ${day}, ${clockOf(template.startMinute)} – ${clockOf(template.endMinute)}`;
}

const WEEKDAYS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;

/** Where the member is in their day, for Aujourd'hui: one state, the most pressing first. */
export type DayState =
  /** On shift now (`current`); `next` may follow it. */
  | { readonly kind: 'on'; readonly shift: MyShift; readonly next: MyShift | null }
  /** The shift is over, its creator still open until `accessEndsAt`. */
  | { readonly kind: 'ended'; readonly shift: MyShift; readonly next: MyShift | null }
  /** The next shift's start margin is open: its creator already is. */
  | { readonly kind: 'soon'; readonly shift: MyShift }
  | { readonly kind: 'later'; readonly shift: MyShift }
  | { readonly kind: 'none' };

export function dayStateOf(mine: MyShifts, now: Date): DayState {
  if (mine.current !== null) return { kind: 'on', shift: mine.current, next: mine.next };
  if (mine.ended !== null) return { kind: 'ended', shift: mine.ended, next: mine.next };
  if (mine.next === null) return { kind: 'none' };
  return new Date(mine.next.accessStartsAt).getTime() <= now.getTime()
    ? { kind: 'soon', shift: mine.next }
    : { kind: 'later', shift: mine.next };
}

/**
 * Why nobody holds a shift, as the agency reads it (recette EQP-03, EQU-01): its member is not at work (his status), or
 * its creator is no longer on his list, so he no longer reads her. The shift stays drawn; its créneau is to fill.
 */
export type Unheld =
  { readonly kind: 'away'; readonly status: PlanningAway['status'] } | { readonly kind: 'without_access' };

/**
 * Who holds none of his shifts, from a planning or a calendar the agency read (`away`, `withoutAccess`; empty for a
 * member): `null` for a shift its member holds. A member away is said by his status first. Read from `now` on, as the
 * server counts it (`heldUntil`): a shift gone by stays as it was planned, never emptied by a status changed since.
 */
export function unheldReader(
  read: {
    readonly away: readonly PlanningAway[];
    readonly withoutAccess: readonly PlanningWithoutAccess[];
  },
  now: Date,
): (shift: {
  readonly memberId: string;
  readonly creatorId: string;
  readonly endsAt: string;
}) => Unheld | null {
  const away = new Map<string, PlanningAway['status']>(read.away.map((one) => [one.memberId, one.status]));
  const cut = new Set(read.withoutAccess.map((one) => `${one.memberId}|${one.creatorId}`));
  return (shift) => {
    if (Date.parse(shift.endsAt) <= now.getTime()) return null;
    const status = away.get(shift.memberId);
    if (status !== undefined) return { kind: 'away', status };
    return cut.has(`${shift.memberId}|${shift.creatorId}`) ? { kind: 'without_access' } : null;
  };
}

/** The reader's status when he is away from the team: suspended, on leave, sick, travelling or gone. */
export type MyAwayStatus = Exclude<TeamMemberStatus, 'active'>;

/** The reader's status when away, `null` at work or outside the team (an owner): what is said first (CHAT-09). */
export function myAwayOf(me: Pick<Me, 'team'>): MyAwayStatus | null {
  const status = me.team?.status ?? 'active';
  return status === 'active' ? null : status;
}

/**
 * What a member away reads at the top of Aujourd'hui, Suivi and Planning, in one card (CHAT-09): his status, and that
 * the server gives him none of his creators until he is back at work (`routedCreatorIds`, ADR 0024).
 */
export const MY_AWAY: Readonly<Record<MyAwayStatus, { readonly title: string; readonly text: string }>> = {
  suspended: {
    title: 'Ton accès est suspendu',
    text: 'Tu n’as plus accès aux conversations de tes créatrices. Parle à ton responsable.',
  },
  on_leave: {
    title: 'Tu es en congé',
    text: 'Tes créatrices te reviennent quand ton responsable note ton retour.',
  },
  sick: {
    title: 'Tu es noté malade',
    text: 'Soigne-toi : tes créatrices te reviennent quand ton responsable note ton retour.',
  },
  travelling: {
    title: 'Tu es en déplacement',
    text: 'Tes créatrices te reviennent quand ton responsable note ton retour.',
  },
  left: {
    title: 'Tu ne fais plus partie de l’équipe',
    text: 'Ton accès aux créatrices est fermé. Pour toute question, écris à ton ancien responsable.',
  },
};

/** Whether the member's creators are open in Impera now (ADR 0025): what Suivi says « Tu n'es pas en poste » about. */
export function accessOpen(mine: MyShifts, now: Date): boolean {
  const state = dayStateOf(mine, now);
  return state.kind === 'on' || state.kind === 'ended' || state.kind === 'soon';
}

/** How far a shift under way has gone, from 0 to 1. */
export function progressOf(shift: Pick<Shift, 'startsAt' | 'endsAt'>, now: Date): number {
  const start = new Date(shift.startsAt).getTime();
  const end = new Date(shift.endsAt).getTime();
  if (end <= start) return 1;
  return Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)));
}
