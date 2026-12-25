import type { LeaveRequest, Planning, PlanningAccount, Shift, ShiftReportList } from '@impera/contracts';
import type { JSX } from 'react';

import { cn } from '@/lib/utils';
import {
  GAP_TO_EXPLAIN,
  gapWaits,
  MEMBER_STATUS,
  memberStatusOf,
  reportOf,
  WITHOUT_PAY_EFFECT,
  withoutPayEffect,
} from '@/reports/model';
import { accountLine, leaveDaysLine, phaseOf } from '@/scheduling/model';
import {
  cityOf,
  dayNumber,
  dayOf,
  lengthOf,
  longDay,
  minuteOf,
  rangeAt,
  weekLabel,
  weekOf,
} from '@/scheduling/time';
import { Icon } from '@/shell/Icon';
import { StateWord } from '@/shell/StateWord';
import { Empty } from '@/shell/states';

/** A shift ahead of a member away from the team: he does not hold it, the agency places it (L08-A06). */
const UNHELD_LINE = 'Tu ne le tiens pas : l’agence le confie à quelqu’un d’autre.';

type ReportState =
  /** Its period is not read yet: nothing is said. */
  | { readonly kind: 'unread' }
  | { readonly kind: 'todo' }
  | {
      readonly kind: 'made';
      /** What the shift says, short. */
      readonly word: string;
      /** The same for a screen reader, after « Rapport du … ». */
      readonly told: string;
      /** He has something to do on it. */
      readonly waits: boolean;
    };

function reportStateOf(shift: Shift, list: ShiftReportList | null, now: Date): ReportState {
  if (!list?.shifts.some((one) => one.id === shift.id)) return { kind: 'unread' };
  const report = reportOf(list.reports, shift.id);
  if (report === null) return { kind: 'todo' };
  // A gap with the platform still waits for him (ADR 0073 § 5).
  if (gapWaits(report, now)) {
    return { kind: 'made', word: GAP_TO_EXPLAIN, told: 'écart à expliquer', waits: true };
  }
  const told = memberStatusOf(report);
  if (withoutPayEffect(report)) return { kind: 'made', word: WITHOUT_PAY_EFFECT, told, waits: false };
  if (report.status === 'rejected') {
    return { kind: 'made', word: 'Renvoyé · Reprendre', told, waits: true };
  }
  return {
    kind: 'made',
    // Sent, waiting for the agency: never read as one still to make (recette CHAT-09).
    word:
      report.status === 'submitted'
        ? `Rapport envoyé · ${MEMBER_STATUS.submitted.toLowerCase()}`
        : `Rapport ${MEMBER_STATUS[report.status].toLowerCase()}`,
    told,
    waits: false,
  };
}

interface Scale {
  /** Whole hours after midnight, `to` past 24 when a shift ends the next day. */
  readonly from: number;
  readonly to: number;
  readonly ticks: readonly number[];
}

/** When a shift starts and ends, in hours after the midnight it starts from. */
function hoursOf(shift: Shift, zone: string): { readonly start: number; readonly end: number } {
  const start = minuteOf(shift.startsAt, zone) / 60;
  return { start, end: start + (Date.parse(shift.endsAt) - Date.parse(shift.startsAt)) / 3_600_000 };
}

/** The hours all the days of the week share: from its earliest start to its latest end, a mark every few hours. */
function scaleOf(shifts: readonly Shift[], zone: string): Scale {
  const all = shifts.map((shift) => hoursOf(shift, zone));
  if (all.length === 0) return { from: 0, to: 0, ticks: [] };
  const from = Math.floor(Math.min(...all.map((one) => one.start)));
  const to = Math.ceil(Math.max(...all.map((one) => one.end)));
  const step = to - from > 12 ? 4 : 2;
  const ticks = Array.from({ length: Math.ceil((to - from) / step) }, (_, index) => from + index * step);
  return { from, to, ticks };
}

/** The half-hours a shift covers on that scale, as grid lines. */
function placeOf(shift: Shift, zone: string, scale: Scale): { readonly from: number; readonly to: number } {
  const { start, end } = hoursOf(shift, zone);
  const from = Math.floor((start - scale.from) * 2) + 1;
  return { from, to: Math.max(from + 1, Math.ceil((end - scale.from) * 2) + 1) };
}

/**
 * Whether two shifts of a day share a half-hour line, and so the column: at the same time, or one right after the
 * other inside the same half-hour.
 */
function sharesLine(one: Shift, other: Shift, zone: string, scale: Scale): boolean {
  const [a, b] = [placeOf(one, zone, scale), placeOf(other, zone, scale)];
  return a.from < b.to && b.from < a.to;
}

/**
 * A chatter's week in one card, a column a day on a computer and a line a day on a phone: his shifts, his leave, the
 * report each finished shift still asks for. A day with nothing keeps its place on a computer, so that the week reads
 * at a glance, and leaves the phone's list.
 */
export function MyWeek({
  planning,
  monday,
  zone,
  today,
  now,
  held,
  away,
  offers,
  reports,
  offeredAbove,
  onSwap,
  onReport,
}: {
  planning: Planning;
  monday: string;
  zone: string;
  today: string;
  now: Date;
  /** His shifts are his to hold: not while he is away from the team (CHAT-09). */
  held: boolean;
  /** The reader's leaves that touch this week, approved or waiting. */
  away: readonly LeaveRequest[];
  offers: ReadonlyMap<string, readonly string[]>;
  /** The reports of the week's periods, `null` until read (when they cannot be, the page says so above the week). */
  reports: ShiftReportList | null;
  /** The shift the page already offers to hand over, large, above the week: its block does not offer it again. */
  offeredAbove: string | null;
  onSwap: (shiftId: string) => void;
  onReport: (shiftId: string) => void;
}): JSX.Element {
  const { shifts } = planning;
  if (shifts.length === 0 && away.length === 0) {
    return (
      <div className="nv-swap" key={monday}>
        <Empty plate icon={<Icon name="calendar" size={20} />} title="Aucun shift cette semaine.">
          Tes shifts apparaissent ici dès que ton manager les pose.
        </Empty>
      </div>
    );
  }
  const accounts = new Map(planning.accounts.map((account) => [account.id, account]));
  const total = shifts.reduce(
    (sum, shift) => sum + new Date(shift.endsAt).getTime() - new Date(shift.startsAt).getTime(),
    0,
  );
  const done = shifts.filter((shift) => phaseOf(shift, now) === 'past').length;
  const count = `${String(shifts.length)} ${shifts.length > 1 ? 'shifts' : 'shift'} · ${lengthOf(total)}`;
  const scale = scaleOf(shifts, zone);
  return (
    <section className="nv-plate my-week nv-swap" key={monday} aria-label={`Semaine du ${weekLabel(monday)}`}>
      <p className="my-week__sum nv-num">
        {/* Days gone by count apart: the week's total read as still ahead on a Sunday (CHA-04). */}
        {done === 0 || done === shifts.length
          ? count
          : `${count} · ${String(done)} ${done > 1 ? 'faits' : 'fait'}`}
      </p>
      <div className="my-week__days" style={{ '--_rows': (scale.to - scale.from) * 2 }}>
        {/* The hours every column of a computer is set on; each shift says its own in words. */}
        <div className="my-week__rail nv-num" aria-hidden="true">
          {scale.ticks.map((hour) => (
            <span key={hour} style={{ '--_from': (hour - scale.from) * 2 + 1 }}>
              {hour % 24} h
            </span>
          ))}
        </div>
        {weekOf(monday).map((day) => {
          const its = shifts
            .filter((shift) => dayOf(shift.startsAt, zone) === day)
            .toSorted((a, b) => a.startsAt.localeCompare(b.startsAt));
          const off = away.filter((leave) => leave.firstDay <= day && day <= leave.lastDay);
          const said = longDay(day);
          const name = day === today ? 'Aujourd’hui' : said.charAt(0).toUpperCase() + said.slice(1);
          const free = its.length === 0 && off.length === 0;
          // A day with nothing is no place to go to: its column alone stays.
          const Day = free ? 'div' : 'section';
          return (
            <Day
              key={day}
              className="my-week__day"
              aria-label={free ? undefined : name}
              data-free={free ? 'true' : undefined}
              data-today={day === today ? 'true' : undefined}
            >
              <h2 className="nv-h3 sr-only">{name}</h2>
              <p className="my-week__date" aria-hidden="true">
                <span>{said.slice(0, 3)}</span>
                <b className="nv-num">{dayNumber(day)}</b>
              </p>
              {off.length === 0 ? null : (
                <div className="my-week__away">
                  {off.map((leave) => (
                    <p key={leave.id} className="my-week__leave" title={leaveDaysLine(leave)}>
                      {leave.status === 'approved' ? 'En congé' : 'Congé demandé'}
                    </p>
                  ))}
                </div>
              )}
              {its.length === 0 ? null : (
                <ul className="my-week__list">
                  {its.map((shift) => (
                    <MyShift
                      key={shift.id}
                      shift={shift}
                      place={placeOf(shift, zone, scale)}
                      beside={its.some((one) => one !== shift && sharesLine(one, shift, zone, scale))}
                      offered={shift.id === offeredAbove}
                      account={accounts.get(shift.platformAccountId) ?? null}
                      accounts={planning.accounts}
                      zone={zone}
                      agency={planning.settings.timeZone}
                      held={held}
                      offeredTo={offers.get(shift.id) ?? []}
                      report={reportStateOf(shift, reports, now)}
                      now={now}
                      onSwap={onSwap}
                      onReport={onReport}
                    />
                  ))}
                </ul>
              )}
            </Day>
          );
        })}
      </div>
    </section>
  );
}

function MyShift({
  shift,
  place,
  beside,
  offered,
  account,
  accounts,
  zone,
  agency,
  held,
  offeredTo,
  report,
  now,
  onSwap,
  onReport,
}: {
  shift: Shift;
  /** Its half-hours on the week's scale, for a computer. */
  place: { readonly from: number; readonly to: number };
  /** Another shift covers some of its hours: on a computer, the two share the day's column. */
  beside: boolean;
  /** Handed over from the card above. */
  offered: boolean;
  account: PlanningAccount | null;
  accounts: readonly PlanningAccount[];
  zone: string;
  agency: string;
  /**
   * His to hold: away from the team, a shift under way is not his « En poste » (CHAT-09), and none is his to offer
   * (CHT-31).
   */
  held: boolean;
  /** The colleagues an open proposal of this shift waits on. */
  offeredTo: readonly string[];
  report: ReportState;
  now: Date;
  onSwap: (shiftId: string) => void;
  onReport: (shiftId: string) => void;
}): JSX.Element {
  const phase = phaseOf(shift, now);
  const hours = rangeAt(shift.startsAt, shift.endsAt, zone);
  const there = rangeAt(shift.startsAt, shift.endsAt, agency);
  const day = `${longDay(dayOf(shift.startsAt, zone))}, ${hours}`;
  // Which account, only where the same creator has several: her name says it otherwise.
  const several =
    account !== null && accounts.filter((one) => one.creatorId === account.creatorId).length > 1;
  return (
    <li
      className="my-shift"
      data-phase={phase}
      data-beside={beside ? 'true' : undefined}
      data-unheld={held || phase === 'past' ? undefined : 'true'}
      style={{ '--_from': place.from, '--_to': place.to }}
    >
      <p className="my-shift__who">{account?.creatorName ?? 'Une créatrice'}</p>
      <p className="my-shift__hours nv-num">{hours.replace(' –', '\u00a0–')}</p>
      {several ? <p className="my-shift__note">{accountLine(account)}</p> : null}
      {hours === there ? null : (
        <p className="my-shift__note nv-num">
          {there} à {cityOf(agency)}
        </p>
      )}
      {offeredTo.length === 0 ? null : (
        <p className="my-shift__note">Proposé à {offeredTo.join(', ')} · en attente de réponse</p>
      )}
      {/* Away from the team, a shift still ahead is not his: said as the agency reads it (recette L08-A06). */}
      {held || phase === 'past' ? null : <p className="my-shift__note">{UNHELD_LINE}</p>}
      {/* Only « En poste » says something the day and its place do not (EQ-18). */}
      {phase !== 'live' || !held ? null : shift.checkedInAt === null ? (
        // Planned is not on post: the words of his own Aujourd'hui, as the agency reads him (recette 25/12).
        <p>
          <StateWord tone="warn">Poste à prendre</StateWord>
        </p>
      ) : (
        <p className="my-shift__live">
          <span className="nv-dot nv-tone--ok nv-dot--live" />
          En poste
        </p>
      )}
      {phase !== 'past' || report.kind === 'unread' ? null : (
        <button
          type="button"
          className={cn('my-shift__do', report.kind === 'todo' && 'is-due')}
          aria-label={
            report.kind === 'todo' ? `Faire mon rapport du ${day}` : `Rapport du ${day} : ${report.told}`
          }
          onClick={() => {
            onReport(shift.id);
          }}
        >
          {report.kind === 'todo' ? (
            'Faire mon rapport'
          ) : (
            <StateWord tone={report.waits ? 'warn' : 'quiet'}>{report.word}</StateWord>
          )}
        </button>
      )}
      {/* Away from the team, he holds no shift: none to offer, the agency places them (recette 16/11, CHT-31). */}
      {phase === 'later' && held && !offered ? (
        <button
          type="button"
          className="my-shift__do"
          aria-label={`Échanger ton shift du ${day}`}
          onClick={() => {
            onSwap(shift.id);
          }}
        >
          <span className="my-shift__word">Échanger</span>
          <Icon name="swap" className="my-shift__glyph" />
        </button>
      ) : null}
    </li>
  );
}
