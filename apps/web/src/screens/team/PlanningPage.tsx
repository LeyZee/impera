import type {
  CalendarAgent,
  MemberAvailability,
  OnDuty,
  Planning,
  Shift,
  ShiftReportList,
  ShiftTemplate,
  TeamMember,
} from '@impera/contracts';
import { slotVersionAt } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useMemo, useRef, useState, type JSX } from 'react';

import { ShiftPanel, type ShiftStart } from './ShiftPanel';
import { ShiftSheet } from './ShiftSheet';
import { OnLeave, PendingLeaves, TeamSwaps, type InTheWay } from './TeamExchanges';
import { TeamNav } from './TeamNav';
import { useMembers } from './api';
import { openStart, unheldLabel } from './model';
import './team.css';

import { ReportPanel } from '@/reports/ReportPanel';
import { useReportsOf } from '@/reports/api';
import { incidentsOf, periodAt } from '@/reports/model';
import { useReopening, type ReportDraft } from '@/reports/reopen';
import { AgencyLoad, AgentLabel, MonthNav, TeamPanel } from '@/scheduling/TeamCalendar';
import { ViewChoice } from '@/scheduling/ViewChoice';
import { WeekNav } from '@/scheduling/WeekNav';
import {
  useCalendar,
  useLeaves,
  usePlanning,
  useOnDuty,
  useSwaps,
  useTeamAvailability,
  useTemplates,
} from '@/scheduling/api';
import { disposCountText, disposOn } from '@/scheduling/availability';
import {
  agentOnSlot,
  cellAgentWords,
  monthLabel,
  monthBounds,
  monthWindow,
  type AgentInSlot,
  type CalendarSearch,
} from '@/scheduling/calendar';
import '@/scheduling/exchanges.css';
import {
  accountLine,
  conflictLines,
  conflictTitle,
  gridOf,
  lateCheckIn,
  lateWords,
  leftOf,
  phaseOf,
  slotRowOf,
  unheldReader,
  type Chip,
  type Fill,
  type GridRow,
  type SlotCell,
  type SlotChip,
  type Unheld,
} from '@/scheduling/model';
import '@/scheduling/scheduling.css';
import {
  addDays,
  cityOf,
  clockAt,
  dayOf,
  lengthOf,
  longDay,
  minuteOf,
  mondayOf,
  rangeAt,
  readerZone,
  shortDay,
  dayNumber,
  weekOf,
  zonedInstant,
} from '@/scheduling/time';
import { tinted } from '@/scheduling/tints';
import { useNow } from '@/scheduling/useNow';
import { Answers } from '@/screens/planning/Exchanges';
import { CreatorsAway } from '@/screens/today/her-limits/HerTold';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';
import { Empty, Failure } from '@/shell/states';

type Open =
  | { readonly kind: 'add'; readonly start: ShiftStart }
  | { readonly kind: 'shift'; readonly id: string }
  // A manager's own report (EQP-02), opened from his shift's sheet.
  | { readonly kind: 'report'; readonly shiftId: string; readonly draft: ReportDraft | null };

const PERIODS = [
  { id: 'semaine', label: 'Semaine' },
  { id: 'mois', label: 'Mois' },
] as const;

const NONE: ReadonlySet<string> = new Set();
const NO_INCIDENTS: ReadonlyMap<string, readonly string[]> = new Map();

/**
 * The leaves read for the page: from the week shown, or this week when it is earlier, over a year less a day, so that
 * every request still to decide is there whatever the week.
 */
function leaveRangeOf(monday: string, thisMonday: string, zone: string): { from: string; to: string } {
  const start =
    monday < thisMonday
      ? monday
      : addDays(monday, 7) > addDays(thisMonday, 365)
        ? addDays(monday, 7 - 365)
        : thisMonday;
  return {
    from: zonedInstant(start, 0, zone).toISOString(),
    to: zonedInstant(addDays(start, 365), 0, zone).toISOString(),
  };
}

/**
 * Équipe › Planning (EQ-02, ADR 0024): the week as rows of accounts and columns of days on one scale of hours, each
 * shift on its member's colour and as tall as it lasts, an empty créneau ahead « Libre » (EQ-01), in amber within the
 * next day; who is on shift right now and who is away on one row above it, and the weekly shifts the server could not place in amber. Read at the
 * agency's hour, the one the team speaks in, or at the reader's own. The owner and an active manager place, move and
 * stop shifts; the server checks every write. The leaves and the chatters' swaps sit around it (ADR 0031): requests to
 * decide first, who is away this week, a shift to fill when its member is on leave, the swaps folded below.
 */
export function PlanningPage({
  userId,
  week,
  member = null,
  onWeek,
  onMember = () => undefined,
  view = {},
  onView = () => undefined,
}: {
  userId: string;
  /** The Monday of the week in the address (`?semaine=`), `null` for this week. */
  week: string | null;
  /** The member whose shifts stand out (`?membre=`), from « Ses shifts » on his record (EQ-11). */
  member?: string | null;
  /** Writes the week shown into the address, `null` for this week. */
  onWeek: (monday: string | null) => void;
  onMember?: (memberId: string | null) => void;
  /** Week or month (`?affichage=mois&mois=…`), kept in the address (CR-12). */
  view?: CalendarSearch;
  onView?: (patch: CalendarSearch) => void;
}): JSX.Element {
  const now = useNow();
  const mine = readerZone();
  const [own, setOwn] = useState(false);
  const [creatorId, setCreatorId] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [open, setOpen] = useState<Open | null>(null);
  // The agency's zone comes with the first planning read; until then the week is the reader's own.
  const [agency, setAgency] = useState<string | null>(null);
  const zone = own || agency === null ? mine : agency;
  const today = dayOf(now, zone);
  const thisMonday = mondayOf(today);
  const monday = week ?? thisMonday;
  const setMonday = (next: string): void => {
    onWeek(next === thisMonday ? null : next);
  };
  const days = weekOf(monday);
  const shown = usePlanning(rangeOf(monday, zone));
  const members = useMembers();
  // Who is dispo on each place to fill (ADR 0171 § 5, trou 16): their weeks, read with the team.
  const weeks = useTeamAvailability(true);
  const toolbar = useRef<HTMLDivElement>(null);
  const templates = useTemplates(true);
  const onDuty = useOnDuty(true);
  const leaves = useLeaves(leaveRangeOf(monday, thisMonday, zone));
  const swaps = useSwaps();
  // Shifts a leave's approval found in its way: lit on the grid, from week to week, while that leave waits.
  const [lit, setLit] = useState<InTheWay | null>(null);
  const ownMemberId = members.data?.find((member) => member.userId === userId)?.id ?? null;
  const flagged = useMemo(
    () =>
      lit !== null &&
      (leaves.data?.leaveRequests.some((leave) => leave.id === lit.leaveId && leave.status === 'pending') ??
        false)
        ? new Set(lit.shiftIds)
        : NONE,
    [lit, leaves.data],
  );
  // Each member in a tone of his own, the same as on the calendar, until someone chooses one in Équipe.
  const data = useMemo(
    () => (shown.data === undefined ? undefined : { ...shown.data, members: tinted(shown.data.members) }),
    [shown.data],
  );
  if (data !== undefined && data.settings.timeZone !== agency) setAgency(data.settings.timeZone);
  // The reports of the week's shifts, read by their periods (one or two): an incident marks its shift (EQ-03).
  const periods = useMemo(
    () =>
      data === undefined
        ? []
        : [
            ...new Set(
              data.shifts.map((shift) => periodAt(new Date(shift.startsAt), data.settings.timeZone)),
            ),
          ].toSorted(),
    [data],
  );
  const reports = useReportsOf(periods).list;
  // His own report opens again here after « Annuler » or a refusal, wherever he went since (EQP-02).
  useReopening('/equipe/planning', (what) => {
    setOpen({ kind: 'report', shiftId: what.shiftId, draft: what.draft });
  });
  const incidents = useMemo(
    () => (reports === null ? NO_INCIDENTS : incidentsOf(reports.reports)),
    [reports],
  );
  const pickedIndex = picked ?? Math.max(0, days.indexOf(today));
  // The team's calendar (CR-12): the agent's hours on the week's grid, the month, each one's hours and the coverage,
  // read at the agency's hour once it is known.
  const agencyToday = agency === null ? today : dayOf(now, agency);
  const thisMonth = agencyToday.slice(0, 7);
  const month = view.mois ?? thisMonth;
  const byMonth = view.affichage === 'mois';
  const window = agency === null || !byMonth ? null : monthWindow(month, agency);
  // The week begins at Monday's first créneau, in the version in force then, and ends at the next Monday's, which a
  // version taking effect in between may move (ADR 0049 § 1).
  const firstMinuteOn = (day: string): number =>
    data === undefined || agency === null
      ? 0
      : (slotVersionAt(data.settings.versions, zonedInstant(day, 0, agency)).slots[0]?.startMinute ?? 0);
  const startMinute = firstMinuteOn(monday);
  const endMinute = firstMinuteOn(addDays(monday, 7));
  const calendar = useCalendar(
    agency === null
      ? null
      : window !== null
        ? { from: window.from.toISOString(), to: window.to.toISOString() }
        : {
            // The week on the agency's créneaux, as its grid: Sunday's last one whole, the one before Monday's first
            // left to the week before (Équipe on #431).
            from: zonedInstant(monday, startMinute, agency).toISOString(),
            to: zonedInstant(addDays(monday, 7), endMinute, agency).toISOString(),
          },
  );
  // The panels under the month sum the month itself, not the six weeks its table shows (Extension on #431).
  const bounds = agency === null || !byMonth ? null : monthBounds(month, agency);
  const monthTotals = useCalendar(
    bounds === null ? null : { from: bounds.from.toISOString(), to: bounds.to.toISOString() },
  );
  const totals = byMonth ? monthTotals.data : calendar.data;
  const weekCalendar = byMonth ? undefined : calendar.data;
  const agents = useMemo(
    () =>
      weekCalendar === undefined ? null : new Map(weekCalendar.agent.map((one) => [one.creatorId, one])),
    [weekCalendar],
  );

  const add = (
    <button
      type="button"
      className="nv-btn nv-btn--neon"
      disabled={data?.accounts.every((account) => account.archived) === true}
      onClick={() => {
        setOpen({ kind: 'add', start: { accountId: null, day: days[pickedIndex] ?? today } });
      }}
    >
      Ajouter un shift
    </button>
  );

  return (
    <Page>
      <PageHeader
        eyebrow="Équipe"
        title={screenLabel('/equipe/planning')}
        tabs={<TeamNav />}
        // No button above a page that could not be read: it would only be greyed out (EQ-22).
        {...(data === undefined
          ? {}
          : {
              actions: (
                <>
                  <ViewChoice
                    label="Période"
                    options={PERIODS}
                    value={byMonth ? 'mois' : 'semaine'}
                    onChange={(next) => {
                      onView({ affichage: next === 'mois' ? 'mois' : undefined });
                    }}
                  />
                  {add}
                </>
              ),
            })}
      />
      {shown.isError && data === undefined ? (
        <Failure
          onRetry={() => {
            void shown.refetch();
          }}
        />
      ) : data === undefined ? (
        <Panel>
          <div className="sc-skeleton sc-skeleton--grid" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
        </Panel>
      ) : (
        <div className="sc-board">
          <div className="sc-toolbar" ref={toolbar}>
            {byMonth ? (
              <MonthNav
                month={month}
                thisMonth={thisMonth}
                onMonth={(next) => {
                  onView({ mois: next === thisMonth ? undefined : next });
                }}
              />
            ) : (
              <WeekNav
                monday={monday}
                thisMonday={thisMonday}
                onMonday={(next) => {
                  setMonday(next);
                  setPicked(next === thisMonday ? null : 0);
                }}
              />
            )}
            {member === null ? null : (
              <Focus
                planning={data}
                memberId={member}
                name={members.data?.find((one) => one.id === member)?.displayName ?? null}
                onClear={() => {
                  onMember(null);
                  // The button goes with the band: the focus lands on the week, which stays.
                  toolbar.current?.querySelector<HTMLElement>('.sc-arrow')?.focus();
                }}
              />
            )}
            <Filters
              planning={data}
              creatorId={creatorId}
              onCreator={setCreatorId}
              agency={data.settings.timeZone}
              mine={mine}
              own={own}
              onOwn={setOwn}
            />
          </div>
          {/* A manager holds shifts too, and a chatter may offer them one (ADR 0031): with no planning of their own on
              their rail, they answer it here, or it would wait until it lapses (recette EQP-01). */}
          {ownMemberId === null || swaps.data === undefined ? null : (
            <Answers
              swaps={swaps.data.swapRequests.filter(
                (swap) => swap.targetMemberId === ownMemberId && swap.status === 'proposed',
              )}
              list={swaps.data}
              zone={zone}
            />
          )}
          {leaves.data === undefined ? null : (
            <PendingLeaves
              list={leaves.data}
              ownMemberId={ownMemberId}
              zone={zone}
              onShowShifts={(inTheWay) => {
                // The week and the day of the first shift in the way, every creator shown, so that it is in sight.
                const first = dayOf(inTheWay.at, zone);
                const week = mondayOf(first);
                setMonday(week);
                setPicked(weekOf(week).indexOf(first));
                setCreatorId(null);
                setLit(inTheWay);
              }}
            />
          )}
          <CreatorsAway
            creators={data.accounts
              .filter((account) => !account.archived)
              .map((account) => ({ id: account.creatorId, displayName: account.creatorName }))}
            until={days[6] ?? monday}
          />
          {/* Who is on shift and who is away, one row of names: the grid comes up the page (EQ-02). */}
          <div className="sc-people">
            <OnDutyStrip
              list={onDuty.data ?? null}
              planning={data}
              zone={zone}
              now={now}
              onShow={(id) => {
                setOpen({ kind: 'shift', id });
              }}
            />
            {leaves.data === undefined ? null : (
              <OnLeave list={leaves.data} from={days[0] ?? monday} to={days[6] ?? monday} now={now} />
            )}
          </div>
          <Conflicts
            planning={data}
            templates={templates.data ?? []}
            zone={zone}
            onShow={(id) => {
              setOpen({ kind: 'shift', id });
            }}
            onFill={(fill) => {
              setOpen({ kind: 'add', start: { accountId: fill.accountId, day: fill.day, fill } });
            }}
          />
          {byMonth ? (
            <TeamPanel
              calendar={calendar}
              failed={false}
              onRetry={() => {
                void calendar.refetch();
              }}
              days={window?.days ?? []}
              month={month}
              today={agencyToday}
              now={now}
              me={ownMemberId}
              focus={member}
              onFocus={onMember}
              fill
              creatorId={creatorId}
            />
          ) : (
            <Grid
              planning={data}
              agents={agents}
              dispos={
                members.data === undefined || weeks.data === undefined
                  ? null
                  : dispoReader(data, members.data, weeks.data.members)
              }
              rows={gridOf(data, days, zone).filter(
                (row) => creatorId === null || row.account.creatorId === creatorId,
              )}
              days={days}
              today={today}
              picked={pickedIndex}
              onPick={setPicked}
              now={now}
              zone={zone}
              loading={shown.isFetching && shown.isPlaceholderData}
              focus={member}
              flagged={flagged}
              incidents={incidents}
              onAdd={(start) => {
                setOpen({ kind: 'add', start });
              }}
              onShow={(id) => {
                setOpen({ kind: 'shift', id });
              }}
            />
          )}
          {agency === null ? null : (
            <p className="sc-zone">
              À l’heure {zone === agency ? `de l’agence (${cityOf(agency)})` : `de ${cityOf(zone)}`}
            </p>
          )}
          {totals === undefined ? null : (
            <AgencyLoad
              calendar={totals}
              period={byMonth ? `en ${monthLabel(month)}` : 'cette semaine'}
              focus={member}
              onFocus={onMember}
            />
          )}
          {swaps.data === undefined ? null : <TeamSwaps list={swaps.data} now={now} zone={zone} />}
        </div>
      )}
      {data === undefined || open === null ? null : (
        <Opened
          open={open}
          userId={userId}
          planning={data}
          members={members.data ?? null}
          templates={templates.data ?? []}
          zone={zone}
          now={now}
          reports={reports}
          onOpen={setOpen}
        />
      )}
    </Page>
  );
}

/** Monday 0 h to the next Monday 0 h, in `zone`. */
function rangeOf(monday: string, zone: string): { from: string; to: string; creatorId: null } {
  return {
    from: zonedInstant(monday, 0, zone).toISOString(),
    to: zonedInstant(addDays(monday, 7), 0, zone).toISOString(),
    creatorId: null,
  };
}

function Opened({
  open,
  userId,
  planning,
  members,
  templates,
  zone,
  now,
  reports,
  onOpen,
}: {
  open: Open;
  userId: string;
  planning: Planning;
  /** `null` while the team is not read, or could not be. */
  members: readonly TeamMember[] | null;
  templates: readonly ShiftTemplate[];
  zone: string;
  now: Date;
  /** The week's reports, `null` while they are not read. */
  reports: ShiftReportList | null;
  onOpen: (open: Open | null) => void;
}): JSX.Element | null {
  const close = (): void => {
    onOpen(null);
  };
  if (open.kind === 'add') {
    return (
      <ShiftPanel
        planning={planning}
        members={members}
        start={open.start}
        today={dayOf(now, planning.settings.timeZone)}
        onClose={close}
        onShowShift={(id) => {
          onOpen({ kind: 'shift', id });
        }}
      />
    );
  }
  if (open.kind === 'report') {
    const { shiftId } = open;
    return (
      <ReportPanel
        key={shiftId + (open.draft?.id ?? '')}
        shiftId={shiftId}
        draft={open.draft}
        from="/equipe/planning"
        // The hours of the week it was opened from: the agency's, or the reader's own on demand (recette Équipe).
        zone={zone}
        onClose={() => {
          // Back on the shift's sheet it was opened from, when the week still shows it (review of #553).
          onOpen(planning.shifts.some((one) => one.id === shiftId) ? { kind: 'shift', id: shiftId } : null);
        }}
      />
    );
  }
  const shift = planning.shifts.find((one) => one.id === open.id);
  if (shift === undefined) return null;
  return (
    <ShiftSheet
      key={shift.id}
      shift={shift}
      planning={planning}
      members={members ?? []}
      templates={templates}
      zone={zone}
      now={now}
      reports={reports === null ? null : reports.reports.filter((one) => one.shiftId === shift.id)}
      userId={userId}
      reportable={reports?.shifts.some((one) => one.id === shift.id) ?? false}
      onReport={() => {
        onOpen({ kind: 'report', shiftId: shift.id, draft: null });
      }}
      onClose={close}
    />
  );
}

/**
 * « Ses shifts », from a member's record (EQ-11): his shifts of the week stand out, the others are dimmed, and the
 * whole team comes back in one tap. He is named from the team, since the planning names only those with a shift or a
 * template in the week read. A landmark, not an announcement.
 */
function Focus({
  planning,
  memberId,
  name: teamName,
  onClear,
}: {
  planning: Planning;
  memberId: string;
  name: string | null;
  onClear: () => void;
}): JSX.Element {
  const name = teamName ?? planning.members.find((one) => one.id === memberId)?.displayName ?? 'Ce membre';
  const his = planning.shifts.filter((shift) => shift.memberId === memberId);
  const total = his.reduce(
    (sum, shift) => sum + new Date(shift.endsAt).getTime() - new Date(shift.startsAt).getTime(),
    0,
  );
  const count = his.length === 1 ? '1 shift' : `${String(his.length)} shifts`;
  return (
    <p className="sc-focus nv-swap">
      <span className="sc-focus__text">
        <b>{name}</b>
        <span className="nv-num">
          {' '}
          · {his.length === 0 ? 'aucun shift cette semaine' : `${count} · ${lengthOf(total)}`}
        </span>
      </span>
      <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" onClick={onClear}>
        Toute l’équipe
      </button>
    </p>
  );
}

function Filters({
  planning,
  creatorId,
  onCreator,
  agency,
  mine,
  own,
  onOwn,
}: {
  planning: Planning;
  creatorId: string | null;
  onCreator: (creatorId: string | null) => void;
  agency: string;
  mine: string;
  own: boolean;
  onOwn: (own: boolean) => void;
}): JSX.Element | null {
  // Never an archived creator (ADR 0071 § 2): her row is her history, not someone to plan.
  const creators = [
    ...new Map(
      planning.accounts
        .filter((account) => !account.archived)
        .map((account) => [account.creatorId, account.creatorName]),
    ),
  ].sort(([, a], [, b]) => a.localeCompare(b, 'fr'));
  const zones = mine !== agency;
  if (creators.length < 2 && !zones) return null;
  return (
    <div className="sc-filters">
      {creators.length < 2 ? null : (
        <div className="tm-choices" role="radiogroup" aria-label="Créatrice">
          <button
            type="button"
            role="radio"
            className="nv-chip"
            aria-checked={creatorId === null}
            onClick={() => {
              onCreator(null);
            }}
          >
            Toutes
          </button>
          {creators.map(([id, name]) => (
            <button
              key={id}
              type="button"
              role="radio"
              className="nv-chip"
              aria-checked={creatorId === id}
              onClick={() => {
                onCreator(id);
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      {zones ? (
        <div className="tm-choices" role="radiogroup" aria-label="Heure affichée">
          <button
            type="button"
            role="radio"
            className="nv-chip"
            aria-checked={!own}
            onClick={() => {
              onOwn(false);
            }}
          >
            {cityOf(agency)}
          </button>
          <button
            type="button"
            role="radio"
            className="nv-chip"
            aria-checked={own}
            onClick={() => {
              onOwn(true);
            }}
          >
            Mon heure ({cityOf(mine)})
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** « En poste maintenant »: who chats on what, until when. */
function OnDutyStrip({
  list,
  planning,
  zone,
  now,
  onShow,
}: {
  list: readonly OnDuty[] | null;
  planning: Planning;
  zone: string;
  now: Date;
  onShow: (shiftId: string) => void;
}): JSX.Element | null {
  // Nobody on shift is no line of its own: the grid shows the hole, in amber, on its « now ».
  if (list === null || list.length === 0) return null;
  const accounts = new Map(planning.accounts.map((account) => [account.id, account]));
  const known = new Set<string>(planning.shifts.map((shift) => shift.id));
  return (
    <section className="sc-duty" aria-labelledby="sc-duty-title">
      <p id="sc-duty-title" className="sc-duty__title">
        {/* Fixed: the shift under way on the grid is the page's one moving sign (CR-12, Charles 02/11 17h56). */}
        <span className="nv-dot nv-tone--ok" />
        En poste maintenant
      </p>
      <ul className="sc-duty__list">
        {list.map((one) => {
          const account = accounts.get(one.platformAccountId);
          // Planned is not on post (recette MAN-02): who has not taken it, and since when.
          const late = lateCheckIn(one, now);
          const body = (
            <>
              <span
                className={late === null ? 'sc-swatch' : 'sc-swatch sc-swatch--late'}
                style={
                  late !== null || one.member.color === null ? undefined : { '--sc-color': one.member.color }
                }
                aria-hidden="true"
              />
              <span className="sc-duty__who">{one.member.displayName}</span>
              <span className="sc-duty__where">{account?.creatorName ?? 'Une créatrice'}</span>
              {late === null ? (
                <span className="sc-duty__until nv-num">jusqu’à {clockAt(one.endsAt, zone)}</span>
              ) : (
                <span className="sc-duty__late nv-num">{lateWords(late)}</span>
              )}
            </>
          );
          return (
            <li key={one.shiftId}>
              {known.has(one.shiftId) ? (
                <button
                  type="button"
                  className="sc-duty__one"
                  onClick={() => {
                    onShow(one.shiftId);
                  }}
                >
                  {body}
                </button>
              ) : (
                <span className="sc-duty__one">{body}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/**
 * « N shifts à pourvoir »: the weekly shifts the server could not place this week, in amber, one line each, with the
 * shift in its way, or « Pourvoir » when its member is on leave (ADR 0031, EQ-03).
 */
function Conflicts({
  planning,
  templates,
  zone,
  onShow,
  onFill,
}: {
  planning: Planning;
  templates: readonly ShiftTemplate[];
  zone: string;
  onShow: (shiftId: string) => void;
  onFill: (fill: Fill) => void;
}): JSX.Element | null {
  const lines = conflictLines(planning.conflicts, templates, planning, zone);
  if (lines.length === 0) return null;
  const known = new Set<string>(planning.shifts.map((shift) => shift.id));
  return (
    <section className="nv-plate sc-conflicts nv-swap" role="status" aria-labelledby="sc-conflicts-title">
      <h2 id="sc-conflicts-title" className="nv-h2 sc-conflicts__title">
        {conflictTitle(lines)}
      </h2>
      <ul className="sc-conflicts__list">
        {lines.map((line) => {
          const shiftId = line.shiftId !== null && known.has(line.shiftId) ? line.shiftId : null;
          return (
            <li key={line.key} className="sc-conflicts__one">
              {/* One line a shift: « jeu. 29 · 23 h – 5 h · Inès — Josué est en congé » (EQ-02, EQ-03). */}
              <p className="sc-conflicts__text">
                <span className="sc-conflicts__when nv-num">{line.when}</span>
                <span className="sc-conflicts__what"> — {line.what}</span>
              </p>
              {line.fill !== null ? (
                <button
                  type="button"
                  className="nv-btn nv-btn--soft nv-btn--sm"
                  onClick={() => {
                    if (line.fill !== null) onFill(line.fill);
                  }}
                >
                  Pourvoir
                </button>
              ) : shiftId === null ? null : (
                <button
                  type="button"
                  className="nv-btn nv-btn--plain nv-btn--sm"
                  onClick={() => {
                    onShow(shiftId);
                  }}
                >
                  Voir le shift
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Grid({
  planning,
  agents,
  dispos,
  rows,
  days,
  today,
  picked,
  onPick,
  now,
  zone,
  loading,
  focus,
  flagged,
  incidents,
  onAdd,
  onShow,
}: {
  planning: Planning;
  /** Each creator's agent (ADR 0048), from the team's calendar; `null` until it is read. */
  agents: ReadonlyMap<string, CalendarAgent> | null;
  /** « 2 dispos » on a place to fill; `null` while the team or its weeks are not read. */
  dispos: DispoReader | null;
  rows: readonly GridRow[];
  days: readonly string[];
  today: string;
  /** On a phone, the one day shown. */
  picked: number;
  onPick: (index: number) => void;
  now: Date;
  zone: string;
  loading: boolean;
  /** The member whose shifts stand out, the others dimmed; `null` for all. */
  focus: string | null;
  /** Shifts to point at: those a leave's approval found in its way. */
  flagged: ReadonlySet<string>;
  /** What the shifts' reports said went wrong, by shift. */
  incidents: ReadonlyMap<string, readonly string[]>;
  onAdd: (start: ShiftStart) => void;
  onShow: (shiftId: string) => void;
}): JSX.Element {
  if (planning.accounts.length === 0) {
    return (
      <Empty
        plate
        icon={<Icon name="calendar" size={20} />}
        title="Ajoute une créatrice et son compte Reveal pour planifier."
        action={
          <Link to="/creatrices" className="nv-btn nv-btn--soft">
            Ajouter une créatrice
          </Link>
        }
      />
    );
  }
  const week = planning.shifts.filter((shift) =>
    rows.some((row) => row.account.id === shift.platformAccountId),
  );
  // The créneaux are the agency's: they line up at its hour, not at another one (EQ-01).
  const lined = zone === planning.settings.timeZone;
  // A member away (suspended, on leave, gone), or one whose creator was taken off his list, holds none of those shifts:
  // they stay drawn, and their places are to fill (recette EQP-03, EQU-01).
  const unheld = unheldReader(planning, now);
  const held = planning.shifts.filter((shift) => unheld(shift) === null);
  const slotted = rows.map((row) =>
    lined
      ? slotRowOf(
          row,
          held.filter((shift) => shift.platformAccountId === row.account.id),
          days,
          planning.settings,
          now,
        )
      : null,
  );
  // The agent in each créneau of each account, on the account's own shifts (the rule of `slotsToFill`).
  const ai = rows.map((row, index) => {
    const cells = slotted[index];
    const agent = agents?.get(row.account.creatorId) ?? null;
    if (cells === null || cells === undefined || agent === null) return null;
    const spans = held
      .filter((shift) => shift.platformAccountId === row.account.id)
      .map((shift) => ({ from: Date.parse(shift.startsAt), to: Date.parse(shift.endsAt) }));
    return new Map(
      [...cells].map(([day, slots]) => [
        day,
        slots.map((slot) => {
          const onSlot = agentOnSlot(agent, { from: slot.from.getTime(), to: slot.to.getTime() }, spans, now);
          // The agent never stands for a second chatter (ADR 0049 § 2): « IA seule » is for a single place.
          return slot.seats === 1 ? onSlot : { ...onSlot, aiAlone: false };
        }),
      ]),
    );
  });
  // The places to fill (ADR 0049 § 2), less a créneau the agent holds alone in Automatique (ADR 0048 § 1): the
  // server's count (`slotsToFill`); those of the next day apart, the ones to act on.
  const places = { soon: 0, later: 0 };
  slotted.forEach((cells, index) => {
    for (const [day, slots] of cells ?? [])
      slots.forEach((slot, slotIndex) => {
        if (slot.open === null || (ai[index]?.get(day)?.[slotIndex]?.aiAlone ?? false)) return;
        places[isSoon(slot.open.from, now) ? 'soon' : 'later'] += slot.places;
      });
  });
  const marked = {
    repeat: week.some((shift) => shift.templateId !== null),
    incident: week.some((shift) => incidents.has(shift.id)),
  };
  return (
    <Panel className="sc-grid-panel">
      {places.soon + places.later === 0 ? null : (
        <p className="sc-places nv-num">
          {places.soon === 0 ? null : (
            <b className="sc-places__soon">{`${placesText(places.soon)} dans les 24\u00a0h`}</b>
          )}
          {places.later === 0 ? null : (
            <span>
              {places.soon === 0
                ? `${placesText(places.later)} cette semaine`
                : `${String(places.later)} plus tard`}
            </span>
          )}
        </p>
      )}
      <div className="sc-days" role="radiogroup" aria-label="Jour affiché">
        {days.map((day, index) => (
          <button
            key={day}
            type="button"
            role="radio"
            className="sc-days__one"
            aria-checked={index === picked}
            data-today={day === today ? 'true' : undefined}
            onClick={() => {
              onPick(index);
            }}
          >
            <span className="sc-days__name">{shortDay(day).split(' ')[0]}</span>
            <span className="sc-days__num nv-num">{dayNumber(day)}</span>
          </button>
        ))}
      </div>
      <div
        className="sc-grid nv-swap"
        key={days[0]}
        role="table"
        aria-label={`Planning de la semaine du ${longDay(days[0] ?? today)}`}
        aria-busy={loading}
        data-loading={loading ? 'true' : undefined}
      >
        <div className="sc-grid__row sc-grid__row--head" role="row">
          <span className="sc-grid__corner" role="columnheader">
            <span className="cal-sr">Créatrice</span>
          </span>
          {days.map((day, index) => (
            <span
              key={day}
              role="columnheader"
              className="sc-grid__day"
              data-today={day === today ? 'true' : undefined}
              data-picked={index === picked ? 'true' : undefined}
              data-past={day < today ? 'true' : undefined}
            >
              <span className="sc-grid__dayname">{shortDay(day).split(' ')[0]}</span>
              <span className="sc-grid__daynum nv-num">{dayNumber(day)}</span>
            </span>
          ))}
        </div>
        {rows.map((row, rowIndex) => (
          <div
            key={row.account.id}
            className="sc-grid__row sc-grid__row--scale nv-enter"
            style={{ '--nv-i': rowIndex }}
            role="row"
          >
            <span className="sc-grid__account" role="rowheader">
              <Avatar
                className="sc-grid__face"
                kind="creator"
                name={row.account.creatorName}
                tint={null}
                size={32}
              />
              <span className="sc-grid__names">
                <span className="sc-grid__creator">{row.account.creatorName}</span>
                {/* « @nora »: the handle reads as the account, « sur Reveal » only cut it (GES-22). */}
                <span className="sc-grid__handle">@{row.account.handle}</span>
                {row.account.archived ? <span className="sc-grid__archived">archivée</span> : null}
                <RowAgent agents={agents} creatorId={row.account.creatorId} />
              </span>
              <Axis
                window={windowOf(slotted[rowIndex]?.get(days[0] ?? '') ?? null, days[0] ?? today, zone)}
                zone={zone}
              />
            </span>
            {days.map((day, index) => (
              <Cell
                key={day}
                day={day}
                chips={row.days.get(day) ?? []}
                slots={slotted[rowIndex]?.get(day) ?? null}
                ai={ai[rowIndex]?.get(day) ?? null}
                agency={planning.settings.timeZone}
                accountId={row.account.id}
                dispos={dispos === null ? null : (from, to) => dispos(row.account.creatorId, from, to)}
                where={`${row.account.creatorName}, ${accountLine(row.account)}`}
                today={day === today}
                picked={index === picked}
                past={day < today}
                closed={row.account.archived}
                now={now}
                zone={zone}
                focus={focus}
                flagged={flagged}
                incidents={incidents}
                unheld={unheld}
                onAdd={onAdd}
                onShow={onShow}
              />
            ))}
          </div>
        ))}
      </div>
      {/* The marks of the grid, said once under it (EQ-24). */}
      {marked.repeat || marked.incident ? (
        <p className="sc-legend">
          {marked.repeat ? (
            <span className="sc-legend__one">
              <RepeatIcon className="sc-legend__icon" />
              Revient chaque semaine
            </span>
          ) : null}
          {marked.incident ? (
            <span className="sc-legend__one">
              <IncidentIcon className="sc-chip__incident" />
              Incident signalé dans le rapport
            </span>
          ) : null}
        </p>
      ) : null}
    </Panel>
  );
}

/** Within a day of what is still to fill, it is amber: further on, it is said quietly (GES-05). */
const SOON_MS = 24 * 3_600_000;
const isSoon = (from: Date, now: Date): boolean => from.getTime() - now.getTime() < SOON_MS;

/** « 1 place libre », « 6 places libres ». */
const placesText = (count: number): string =>
  count === 1 ? '1 place libre' : `${String(count)} places libres`;

/** What a day's column covers: from its first créneau to the next day's, or midnight to midnight at another hour. */
interface DayWindow {
  readonly from: number;
  readonly to: number;
  /** The instants its lines and its hours stand at: its créneaux, or every six hours. */
  readonly marks: readonly number[];
}

function windowOf(slots: readonly SlotCell[] | null, day: string, zone: string): DayWindow {
  const first = slots?.[0];
  const last = slots?.at(-1);
  if (slots === null || first === undefined || last === undefined) {
    return {
      from: zonedInstant(day, 0, zone).getTime(),
      to: zonedInstant(addDays(day, 1), 0, zone).getTime(),
      marks: [0, 6, 12, 18].map((hour) => zonedInstant(day, hour * 60, zone).getTime()),
    };
  }
  return {
    from: first.from.getTime(),
    to: last.to.getTime(),
    marks: slots.map((slot) => slot.from.getTime()),
  };
}

const percent = (at: number, window: DayWindow): number =>
  (Math.min(Math.max(at, window.from), window.to) - window.from) / ((window.to - window.from) / 100);

/** The hours of the scale, beside a creator's name: one line each créneau. */
function Axis({ window, zone }: { window: DayWindow; zone: string }): JSX.Element {
  return (
    <span className="sc-axis" aria-hidden="true">
      {window.marks.map((at) => (
        <span key={at} className="sc-axis__hour nv-num" style={{ top: `${String(percent(at, window))}%` }}>
          {clockAt(new Date(at), zone)}
        </span>
      ))}
    </span>
  );
}

interface Placed {
  readonly key: string;
  readonly from: number;
  readonly to: number;
  /** A place to fill: beside someone's shift, it gives them the room. */
  readonly open?: boolean;
  readonly node: JSX.Element;
}

/** Créneaux to fill, one after the other, drawn as one. */
interface OpenRun {
  readonly first: NonNullable<SlotCell['open']>;
  to: Date;
  slots: number;
  readonly soon: boolean;
  readonly words: string;
  readonly free: string | null;
  readonly slot: SlotCell;
}

/**
 * What overlaps sits side by side: each block takes the first lane free at its start. A lane of places to fill alone is
 * half as wide as one of shifts, whose names must read.
 */
function lanesOf(
  blocks: readonly Placed[],
): readonly { readonly block: Placed; readonly left: number; readonly width: number }[] {
  const sorted = blocks.toSorted((a, b) => a.from - b.from || b.to - a.to);
  const ends: number[] = [];
  const placed: { block: Placed; lane: number; group: number }[] = [];
  // The share of each lane, run by run.
  const shares: number[][] = [];
  let group = -1;
  for (const block of sorted) {
    // Nothing goes on at its start: a new run of blocks, as wide as the column again.
    if (ends.every((end) => end <= block.from)) {
      ends.length = 0;
      group += 1;
    }
    const free = ends.findIndex((end) => end <= block.from);
    const lane = free === -1 ? ends.length : free;
    ends[lane] = block.to;
    const run = (shares[group] ??= []);
    run[lane] = Math.max(run[lane] ?? 1, block.open === true ? 1 : 2);
    placed.push({ block, lane, group });
  }
  return placed.map(({ block, lane, group: run }) => {
    const lanes = shares[run] ?? [];
    const whole = lanes.reduce((sum, one) => sum + one, 0) / 100;
    const before = lanes.slice(0, lane).reduce((sum, one) => sum + one, 0);
    return { block, left: before / whole, width: (lanes[lane] ?? 1) / whole };
  });
}

function Cell({
  day,
  chips,
  slots,
  ai,
  agency,
  accountId,
  dispos,
  where,
  today,
  picked,
  past,
  closed,
  now,
  zone,
  focus,
  flagged,
  incidents,
  unheld,
  onAdd,
  onShow,
}: {
  day: string;
  chips: readonly Chip[];
  /** The day cut into the agency's créneaux, `null` when they do not line up (another hour, too many créneaux). */
  slots: readonly SlotCell[] | null;
  /** The agent in each créneau, in the same order; `null` when there is none or it is not read yet. */
  ai: readonly { readonly agent: AgentInSlot | null; readonly aiAlone: boolean }[] | null;
  /** The agency's zone: the hours a new shift is made in. */
  agency: string;
  accountId: string;
  dispos: ((from: Date, to: Date) => string | null) | null;
  /** The creator and the account (« Nora Vidal, @nora sur Reveal »): two accounts of hers never read the same. */
  where: string;
  today: boolean;
  picked: boolean;
  past: boolean;
  /** Its creator is archived (ADR 0071 § 2): her history only, nothing is added to it. */
  closed: boolean;
  now: Date;
  zone: string;
  focus: string | null;
  flagged: ReadonlySet<string>;
  incidents: ReadonlyMap<string, readonly string[]>;
  /** Why nobody holds a shift, `null` when its member does. */
  unheld: (shift: Shift) => Unheld | null;
  onAdd: (start: ShiftStart) => void;
  onShow: (shiftId: string) => void;
}): JSX.Element {
  const window = windowOf(slots, day, zone);
  const blocks: Placed[] = [];
  // Each shift once a day, over its own hours; « suite » on a later créneau of the day is the same block.
  const shifts: readonly (Chip | SlotChip)[] =
    slots === null ? chips : slots.flatMap((slot) => slot.chips.filter((chip) => !chip.carried));
  for (const chip of shifts) {
    const from = Math.max(window.from, Date.parse(chip.shift.startsAt));
    blocks.push({
      key: chip.shift.id,
      from: Math.min(from, window.to),
      to: Math.min(window.to, Math.max(from, Date.parse(chip.shift.endsAt))),
      node: (
        <ShiftChip
          chip={chip}
          earlier={'earlier' in chip && chip.earlier}
          now={now}
          zone={zone}
          muted={focus !== null && chip.shift.memberId !== focus}
          flagged={flagged.has(chip.shift.id)}
          incident={incidents.has(chip.shift.id)}
          unheld={unheld(chip.shift)}
          onShow={onShow}
        />
      ),
    });
  }
  // Créneaux to fill that follow each other read as one stretch, the first of them prefilled at a touch; one that
  // someone could take, or that already has a chatter, stands alone, so that it is said.
  let run: { block: OpenRun; plain: boolean; words: string } | null = null;
  const runs: OpenRun[] = [];
  slots?.forEach((slot, index) => {
    if (slot.open === null) return;
    const { from, to } = slot.open;
    if (ai?.[index]?.aiAlone === true) {
      // Nobody but the agent, in Automatique: nothing to fill (ADR 0048 § 1).
      const hours = rangeAt(from.toISOString(), to.toISOString(), zone);
      blocks.push({
        key: `agent-${String(from.getTime())}`,
        from: from.getTime(),
        to: to.getTime(),
        node: (
          <span className="cal-alone" role="img" aria-label={`${hours}, Lyah seule`}>
            Lyah
            <span className="cal-hours sc-track__hours nv-num">{hours}</span>
          </span>
        ),
      });
      return;
    }
    const free = dispos?.(from, to) ?? null;
    const plain = free === null && slot.places === 1 && slot.seats === 1;
    const soon = isSoon(from, now);
    const words = cellAgentWords(ai?.[index]?.agent ?? null, slot, zone);
    if (
      run !== null &&
      plain &&
      run.plain &&
      run.words === words &&
      run.block.soon === soon &&
      run.block.to.getTime() === from.getTime()
    ) {
      run.block.to = to;
      run.block.slots += 1;
      return;
    }
    const block: OpenRun = { first: slot.open, to, slots: 1, soon, words, free, slot };
    runs.push(block);
    run = { block, plain, words };
  });
  for (const one of runs)
    blocks.push({
      key: `open-${String(one.first.from.getTime())}`,
      from: one.first.from.getTime(),
      to: one.to.getTime(),
      open: true,
      node: (
        <OpenStretch
          open={one.first}
          until={one.to}
          slots={one.slots}
          second={one.slot.seats === 2 && one.slot.places === 1}
          places={one.slot.places}
          soon={one.soon}
          agency={agency}
          zone={zone}
          where={where}
          agentWords={one.words}
          dispos={one.free}
          onAdd={(start) => {
            onAdd({ accountId, ...start });
          }}
        />
      ),
    });
  const at = now.getTime();
  return (
    <div
      className="sc-grid__cell"
      role="cell"
      data-today={today ? 'true' : undefined}
      data-picked={picked ? 'true' : undefined}
      data-past={past ? 'true' : undefined}
    >
      <div className="sc-track">
        {window.marks.map((mark) => (
          <i
            key={mark}
            className="sc-track__line"
            data-hour={clockAt(new Date(mark), zone)}
            style={{ top: `${String(percent(mark, window))}%` }}
            aria-hidden="true"
          />
        ))}
        {lanesOf(blocks).map(({ block, left, width }) => (
          <div
            key={block.key}
            className="sc-track__block"
            style={{
              top: `${String(percent(block.from, window))}%`,
              height: `${String(percent(block.to, window) - percent(block.from, window))}%`,
              left: `${String(left)}%`,
              width: `${String(width)}%`,
            }}
          >
            {block.node}
          </div>
        ))}
        {at >= window.from && at < window.to ? (
          <i
            className="sc-track__now"
            style={{ top: `${String(percent(at, window))}%` }}
            aria-hidden="true"
          />
        ) : null}
      </div>
      {past || closed ? null : (
        <button
          type="button"
          className="sc-add"
          aria-label={`Ajouter un shift le ${longDay(day)} sur ${where}`}
          title={`Ajouter un shift le ${longDay(day)} sur ${where}`}
          onClick={() => {
            onAdd({ accountId, day });
          }}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 3.5v9M3.5 8h9" />
          </svg>
        </button>
      )}
    </div>
  );
}

/**
 * « Libre » on what is left of a créneau with nobody: its hours, « maintenant – 0 h » for the créneau under way
 * (never « 20 h 01 », recette #564), and the panel « Pourvoir un shift » opens on them, from the next quarter hour. In amber within
 * the next day only, quiet further on: the grid shows who works, the corner counts the places (GES-05).
 */
function OpenStretch({
  open,
  until = open.to,
  slots = 1,
  second = false,
  places = 1,
  soon = false,
  agency,
  zone,
  where,
  agentWords = '',
  dispos = null,
  onAdd,
}: {
  open: { readonly from: Date; readonly to: Date; readonly now: boolean };
  /** The end of the last créneau of the stretch, when several follow each other. */
  until?: Date;
  slots?: number;
  /** A chatter already holds the créneau, which wants two (ADR 0049 § 2): « + 2e chatteur ». */
  second?: boolean;
  /** The places to fill there: two on a créneau that wants two and has nobody. */
  places?: number;
  /** It begins within the next 24 hours: the one place still in amber. */
  soon?: boolean;
  agency: string;
  zone: string;
  where: string;
  /** The agent on that créneau, said after it (« ; l’IA en copilote »), empty when he is not there. */
  agentWords?: string;
  /** « 2 dispos »: members whose week covers the whole of it (ADR 0171 § 5); `null` for none or not read. */
  dispos?: string | null;
  onAdd: (hours: Pick<ShiftStart, 'day' | 'hours' | 'open'>) => void;
}): JSX.Element {
  const hours = open.now
    ? `maintenant – ${clockAt(until.toISOString(), zone)}`
    : rangeAt(open.from.toISOString(), until.toISOString(), zone);
  const allDay = !open.now && until.getTime() - open.from.getTime() >= 23 * 3_600_000;
  const several = slots === 1 ? null : `${String(slots)} créneaux`;
  return (
    <button
      type="button"
      className="sc-slot__fill"
      data-second={second ? 'true' : undefined}
      data-soon={soon ? 'true' : undefined}
      data-now={open.now ? 'true' : undefined}
      aria-label={`${second ? '+ 2e chatteur' : places === 2 ? '2 places libres' : 'Libre'} : ${hours}${several === null ? '' : `, ${several}`}, le ${longDay(dayOf(open.from, zone))} sur ${where}${agentWords}${dispos === null ? '' : `, ${dispos}`}`}
      onClick={() => {
        const endMinute = minuteOf(open.to, agency);
        onAdd({
          day: dayOf(open.from, agency),
          hours: { startMinute: openStart(open, agency, endMinute), endMinute },
          open: true,
        });
      }}
    >
      <span className="sc-slot__label">
        {second ? '+ 2e chatteur' : places === 2 ? '2 places libres' : 'Libre'}
      </span>
      <span className="sc-slot__hours nv-num">{allDay ? 'toute la journée' : hours}</span>
      {several === null ? null : <span className="sc-slot__several">{several}</span>}
      {dispos === null ? null : (
        <span className="sc-slot__dispos" aria-hidden="true">
          {dispos}
        </span>
      )}
    </button>
  );
}

/** The agent of the creator of a row, under its account (ADR 0048 § 2). */
function RowAgent({
  agents,
  creatorId,
}: {
  agents: ReadonlyMap<string, CalendarAgent> | null;
  creatorId: string;
}): JSX.Element | null {
  const agent = agents?.get(creatorId);
  return agent === undefined ? null : <AgentLabel agent={agent} quiet />;
}

/** The mark of a weekly shift; `titled` on a chip, where its tip says it (the legend says it in words). */
function RepeatIcon({ className, titled = false }: { className: string; titled?: boolean }): JSX.Element {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true">
      {titled ? <title>Revient chaque semaine</title> : null}
      <path d="M3 7a5 5 0 0 1 8.5-3.5L13 5M13 2v3h-3M13 9a5 5 0 0 1-8.5 3.5L3 11M3 14v-3h3" />
    </svg>
  );
}

function IncidentIcon({ className, titled = false }: { className: string; titled?: boolean }): JSX.Element {
  return (
    <svg className={className} viewBox="0 0 16 16" aria-hidden="true">
      {titled ? <title>Incident signalé dans le rapport</title> : null}
      <path d="M8 2.6 14.2 13.4H1.8Z" />
      <path d="M8 6.6v3M8 11.5v.01" />
    </svg>
  );
}

function ShiftChip({
  chip,
  earlier,
  now,
  zone,
  muted,
  flagged,
  incident,
  unheld,
  onShow,
}: {
  chip: Chip;
  /** Begun in an earlier créneau of another day (a phone shows one day): its hours come after « … ». */
  earlier: boolean;
  now: Date;
  zone: string;
  /** Another member's, while one member's shifts stand out. */
  muted: boolean;
  flagged: boolean;
  /** Its report says something went wrong. */
  incident: boolean;
  /** Why nobody holds it: its member is away, or its creator is off his list. */
  unheld: Unheld | null;
  onShow: (shiftId: string) => void;
}): JSX.Element {
  const { shift, member } = chip;
  const phase = phaseOf(shift, now);
  const name = member?.displayName ?? 'Un membre';
  // Read again on the next day, it ends there: no « +1 ».
  const overnight = chip.overnight && !earlier;
  // Under way with nobody on it (EQP-03): neither « en poste » nor the time left.
  const onShift = phase === 'live' && unheld === null;
  // Planned is not on post (recette MAN-02): under way without his « Je prends mon poste », said in amber.
  const late = onShift ? lateCheckIn(shift, now) : null;
  return (
    <button
      type="button"
      className="sc-chip"
      data-phase={phase}
      data-muted={muted ? 'true' : undefined}
      data-flagged={flagged ? 'true' : undefined}
      data-incident={incident ? 'true' : undefined}
      data-away={unheld === null ? undefined : 'true'}
      data-repeat={shift.templateId === null ? undefined : 'true'}
      data-late={late === null ? undefined : 'true'}
      data-color={late !== null || member?.color === null || member === null ? undefined : 'true'}
      style={
        late !== null || member?.color === null || member === null
          ? undefined
          : { '--sc-color': member.color }
      }
      aria-label={`${name}, ${rangeAt(shift.startsAt, shift.endsAt, zone)}${chip.continued || earlier ? ', commencé la veille' : ''}${overnight ? ', jusqu’au lendemain' : ''}${onShift ? (late === null ? `, en poste, ${leftOf(shift, now)}` : `, ${lateWords(late)}`) : ''}${flagged ? ', pendant un congé à valider' : ''}${incident ? ', incident signalé' : ''}${unheld === null || phase === 'past' ? '' : `, ${unheldLabel(unheld).toLowerCase()}, à pourvoir`}`}
      onClick={() => {
        onShow(shift.id);
      }}
    >
      <span className="sc-chip__who">
        {/* A long name gives way with an ellipsis; the marks keep their place (EQ-24). */}
        <span className="sc-chip__name">{name}</span>
        {incident ? <IncidentIcon className="sc-chip__incident" titled /> : null}
      </span>
      <span className="sc-chip__hours nv-num">
        {chip.continued || earlier ? '… ' : ''}
        {rangeAt(shift.startsAt, shift.endsAt, zone)}
        {overnight ? <span className="sc-chip__night"> +1</span> : null}
      </span>
      {/* The shift under way: its edge breathes in the member's colour (CSS) and says what is left. */}
      {!onShift ? null : late === null ? (
        <span className="sc-chip__left nv-num">{leftOf(shift, now)}</span>
      ) : (
        <span className="sc-chip__away" aria-hidden="true">
          Pas en poste
        </span>
      )}
      {/* Nobody holds it (EQP-03): said in words, its places counted « à pourvoir ». Gone by, it is only history. */}
      {unheld === null || phase === 'past' ? null : (
        <span className="sc-chip__away" aria-hidden="true">
          {unheldLabel(unheld)}
        </span>
      )}
      {shift.templateId === null ? null : <RepeatIcon className="sc-chip__repeat" titled />}
    </button>
  );
}

type DispoReader = (creatorId: string, from: Date, to: Date) => string | null;

/** « 2 dispos » on a place of a creator: her active members whose week covers all of it, with no shift over it. */
function dispoReader(
  planning: Planning,
  members: readonly TeamMember[],
  weeks: readonly MemberAvailability[],
): DispoReader {
  return (creatorId, from, to) =>
    disposCountText(
      disposOn({ creatorId, from, to }, members, weeks, (memberId) =>
        planning.shifts.some(
          (shift) =>
            shift.memberId === memberId && new Date(shift.startsAt) < to && new Date(shift.endsAt) > from,
        ),
      ),
    );
}
