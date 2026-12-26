import type { PayPeriod, Planning, Shift, ShiftSwapList, TeamMember } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { Answers, MyLeaves, MySwaps, namesOf } from './Exchanges';
import { LeavePanel } from './LeavePanel';
import { AvailabilityPanel, MyAvailability } from './MyAvailability';
import { MyWeek } from './MyWeek';
import './my-planning.css';
import { NextShift } from './NextShift';
import { SwapPanel } from './SwapPanel';

import { ReportPanel } from '@/reports/ReportPanel';
import { useReportsOf } from '@/reports/api';
import { periodAt } from '@/reports/model';
import { useReopening, type ReportDraft } from '@/reports/reopen';
import '@/reports/reports.css';
import { CalendarLinkBody, SHIFT_LINK_WORDS } from '@/scheduling/CalendarLinkBody';
import { MyAwayCard } from '@/scheduling/MyAwayCard';
import { MonthNav, TeamPanel } from '@/scheduling/TeamCalendar';
import { ViewChoice } from '@/scheduling/ViewChoice';
import { WeekNav } from '@/scheduling/WeekNav';
import { useCalendar, useLeaves, useMyAvailability, usePlanning, useSwaps } from '@/scheduling/api';
import { monthWindow, type CalendarSearch } from '@/scheduling/calendar';
import '@/scheduling/exchanges.css';
import { phaseOf, type MyAwayStatus } from '@/scheduling/model';
import '@/scheduling/scheduling.css';
import { addDays, cityOf, dayOf, mondayOf, readerZone, weekOf, zonedInstant } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { useMembers } from '@/screens/team/api';
import '@/screens/team/team.css';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { Failure } from '@/shell/states';

/** The chatter's Planning in the address: the week, and the team's calendar by week or month (CR-12). */
export type MyPlanningSearch = CalendarSearch & { readonly semaine?: string | undefined };

type Open =
  | { readonly kind: 'leave' }
  /** « Mes dispos »: the week he can work (ADR 0171, trou 16). */
  | { readonly kind: 'dispos' }
  /** « Dans mon téléphone »: the link that puts his shifts in his phone's calendar (CR-12; Moi › Calendrier before). */
  | { readonly kind: 'phone' }
  | { readonly kind: 'swap'; readonly shift: Shift; readonly creatorName: string | undefined }
  | { readonly kind: 'report'; readonly shiftId: string; readonly draft: ReportDraft | null };

/** The periods a week's shifts fall in, at the agency's hour: one, or two across a 1st or a 16th. */
function periodsOf(planning: Planning | undefined): PayPeriod[] {
  if (planning === undefined) return [];
  const zone = planning.settings.timeZone;
  return [...new Set(planning.shifts.map((shift) => periodAt(new Date(shift.startsAt), zone)))].toSorted();
}

/** A leave read a month back and eleven ahead: what is under way, what is coming, what was just answered. */
function leaveRangeOf(today: string, zone: string): { from: string; to: string } {
  return {
    from: zonedInstant(addDays(today, -31), 0, zone).toISOString(),
    to: zonedInstant(addDays(today, 334), 0, zone).toISOString(),
  };
}

/**
 * Planning of a chatter (ADR 0024, EQ-02): their own shifts, week by week, in their own time; the agency's hour
 * beside it when it differs, since that is the hour the team speaks in. The next shift answers first; the week follows,
 * a column a day. Leaves and swaps sit around it (ADR 0031): the proposals waiting for their answer on top, what they
 * can give, their leaves and their swaps folded in one card below.
 */
export function MyPlanningPage({
  userId,
  away = null,
  search = {},
  onSearch = () => undefined,
}: {
  userId: string;
  /** His status when he is away from the team: said first, and no shift of his reads « En poste » (CHAT-09). */
  away?: MyAwayStatus | null;
  /** What the address keeps (`?vue=equipe&affichage=mois&mois=…&semaine=…`), there again on return (CR-12). */
  search?: MyPlanningSearch;
  onSearch?: (next: MyPlanningSearch) => void;
}): JSX.Element {
  const now = useNow();
  // A chatter reads their own record alone: who they are, in which zone their shifts and leave days fall.
  const members = useMembers();
  const me = members.data?.find((member) => member.userId === userId) ?? null;
  // One « ton heure » on the whole page, the one of his record, as the leave asks it; the device's only while the
  // record is not read (recette 05/11, CHAT-11).
  const zone = me?.timeZone ?? readerZone();
  const today = dayOf(now, zone);
  const thisMonday = mondayOf(today);
  const [shown, setShown] = useState<MyPlanningSearch>(search);
  const show = (patch: MyPlanningSearch): void => {
    const next = { ...shown, ...patch };
    setShown(next);
    onSearch(next);
  };
  const monday = shown.semaine ?? thisMonday;
  const setMonday = (next: string): void => {
    show({ semaine: next === thisMonday ? undefined : next });
  };
  const team = shown.vue === 'equipe';
  const [open, setOpen] = useState<Open | null>(null);
  const availability = useMyAvailability();
  const planning = usePlanning({
    from: zonedInstant(monday, 0, zone).toISOString(),
    to: zonedInstant(addDays(monday, 7), 0, zone).toISOString(),
    creatorId: null,
  });
  // The team's calendar speaks the agency's hour: its créneaux line up there (EQ-01). Read once that hour is known.
  const agency = planning.data?.settings.timeZone ?? null;
  const agencyToday = agency === null ? today : dayOf(now, agency);
  const thisMonth = agencyToday.slice(0, 7);
  const month = shown.mois ?? thisMonth;
  const byMonth = shown.affichage === 'mois';
  const window = agency === null || !team ? null : byMonth ? monthWindow(month, agency) : null;
  const calendar = useCalendar(
    agency === null || !team
      ? null
      : window !== null
        ? { from: window.from.toISOString(), to: window.to.toISOString() }
        : {
            from: zonedInstant(monday, 0, agency).toISOString(),
            to: zonedInstant(addDays(monday, 7), 0, agency).toISOString(),
          },
  );
  const [focus, setFocus] = useState<string | null>(null);
  const leaves = useLeaves(leaveRangeOf(today, zone));
  const swaps = useSwaps();
  // His next shift is the screen's answer, whatever week is turned to: this week's, or the week after's once this one
  // has nothing left ahead (a Sunday evening; recette visuelle 16/11, CHA-04).
  const current = usePlanning({
    from: zonedInstant(thisMonday, 0, zone).toISOString(),
    to: zonedInstant(addDays(thisMonday, 7), 0, zone).toISOString(),
    creatorId: null,
  });
  const thisWeek = current.data === undefined ? null : mineOf(current.data, me);
  const inThisWeek = thisWeek === null ? null : nextOf(thisWeek.shifts, now);
  const following = usePlanning(
    {
      from: zonedInstant(addDays(thisMonday, 7), 0, zone).toISOString(),
      to: zonedInstant(addDays(thisMonday, 14), 0, zone).toISOString(),
      creatorId: null,
    },
    !team && thisWeek !== null && inThisWeek === null,
  );
  const nextWeek = following.data === undefined ? null : mineOf(following.data, me);
  const next = inThisWeek ?? (nextWeek === null ? null : nextOf(nextWeek.shifts, now));
  const swapOf = (shiftId: string): Open | null => {
    // The next shift can stand in another week than the one shown.
    const source = [planning.data, current.data, nextWeek]
      .filter((one) => one !== undefined && one !== null)
      .find((one) => one.shifts.some((shift) => shift.id === shiftId));
    const shift = source?.shifts.find((one) => one.id === shiftId);
    if (source === undefined || shift === undefined) return null;
    const creatorName = source.accounts.find(
      (account) => account.id === shift.platformAccountId,
    )?.creatorName;
    return { kind: 'swap', shift, creatorName };
  };
  // A finished shift says where its report is, and makes it from here as Aujourd'hui does (EQ-19).
  const reports = useReportsOf(periodsOf(planning.data));
  useReopening('/planning', (what) => {
    setOpen({ kind: 'report', shiftId: what.shiftId, draft: what.draft });
  });

  return (
    <Page>
      <PageHeader
        title="Planning"
        controls={
          <div className="my-plan__bar">
            <ViewChoice
              label="Planning affiché"
              options={[
                { id: 'mine', label: 'Mes shifts' },
                { id: 'team', label: 'L’équipe' },
              ]}
              value={team ? 'team' : 'mine'}
              onChange={(view) => {
                show({ vue: view === 'team' ? 'equipe' : undefined });
              }}
            />
            {team ? (
              <ViewChoice
                label="Période"
                options={[
                  { id: 'week', label: 'Semaine' },
                  { id: 'month', label: 'Mois' },
                ]}
                value={byMonth ? 'month' : 'week'}
                onChange={(period) => {
                  show({ affichage: period === 'month' ? 'mois' : undefined });
                }}
              />
            ) : null}
            {team && byMonth ? (
              <MonthNav
                month={month}
                thisMonth={thisMonth}
                onMonth={(next) => {
                  show({ mois: next === thisMonth ? undefined : next });
                }}
              />
            ) : (
              <WeekNav monday={monday} thisMonday={thisMonday} onMonday={setMonday} />
            )}
            {/* Said only when his hour is not the agency's: otherwise there is one hour, and nothing to tell apart. */}
            {agency === null || cityOf(agency) === cityOf(zone) ? null : (
              <p className="my-plan__zone">
                {team ? `À l’heure de l’agence (${cityOf(agency)})` : `À ton heure (${cityOf(zone)})`}
              </p>
            )}
          </div>
        }
      />
      <div className="sc-stack my-plan">
        {away === null ? null : <MyAwayCard status={away} />}
        {/* The planning silent says it for the page: the lines of its other reads keep quiet then (ETA-05). */}
        {members.isError && me === null && !planning.isError ? (
          <Failure
            inline
            className="sc-inline-warn sc-unread nv-swap"
            onRetry={() => {
              void members.refetch();
            }}
          >
            Un congé ne peut pas encore être demandé : réessaie dans un instant.
          </Failure>
        ) : null}
        {reports.failed && !planning.isError ? (
          <Failure inline className="sc-inline-warn sc-unread nv-swap" onRetry={reports.retry}>
            Tes rapports n’ont pas pu être lus : réessaie dans un instant.
          </Failure>
        ) : null}
        {me === null || swaps.data === undefined ? null : (
          <Answers
            swaps={swaps.data.swapRequests.filter(
              (swap) => swap.targetMemberId === me.id && swap.status === 'proposed',
            )}
            list={swaps.data}
            zone={zone}
          />
        )}
        {team || next === null || away !== null || members.isPending ? null : (
          <NextShift
            shift={next}
            creatorName={
              [...(current.data?.accounts ?? []), ...(nextWeek?.accounts ?? [])].find(
                (account) => account.id === next.platformAccountId,
              )?.creatorName
            }
            offeredTo={offersOf(swaps.data, me).get(next.id) ?? []}
            zone={zone}
            today={today}
            now={now}
            onSwap={() => {
              setOpen(swapOf(next.id));
            }}
          />
        )}
        {team ? (
          <TeamPanel
            calendar={calendar}
            failed={planning.isError && agency === null}
            onRetry={() => {
              void (agency === null ? planning.refetch() : calendar.refetch());
              if (members.isError) void members.refetch();
            }}
            days={window?.days ?? weekOf(monday)}
            month={byMonth ? month : null}
            today={agencyToday}
            now={now}
            me={me?.id ?? null}
            focus={focus}
            onFocus={setFocus}
          />
        ) : planning.isError ? (
          <Failure
            onRetry={() => {
              void planning.refetch();
              if (members.isError) void members.refetch();
            }}
          />
        ) : planning.data === undefined || members.isPending ? (
          <Panel>
            <div className="sc-skeleton" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
          </Panel>
        ) : (
          <MyWeek
            planning={mineOf(planning.data, me)}
            monday={monday}
            zone={zone}
            today={today}
            now={now}
            held={away === null}
            away={(leaves.data?.leaveRequests ?? []).filter(
              (leave) =>
                (leave.status === 'approved' || leave.status === 'pending') &&
                leave.firstDay <= addDays(monday, 6) &&
                leave.lastDay >= monday,
            )}
            offers={offersOf(swaps.data, me)}
            reports={reports.list}
            offeredAbove={next !== null && away === null ? next.id : null}
            onSwap={(shiftId) => {
              setOpen(swapOf(shiftId));
            }}
            onReport={(shiftId) => {
              setOpen({ kind: 'report', shiftId, draft: null });
            }}
          />
        )}
        {me === null ? null : (
          <div className="nv-plate my-plan__folds">
            <MyAvailability
              now={now}
              color={me.color}
              onEdit={() => {
                setOpen({ kind: 'dispos' });
              }}
            />
            {leaves.data === undefined ? null : (
              <MyLeaves
                leaves={leaves.data.leaveRequests}
                now={now}
                onAsk={() => {
                  setOpen({ kind: 'leave' });
                }}
              />
            )}
            {swaps.data === undefined ? null : <MySwaps list={swaps.data} memberId={me.id} zone={zone} />}
            {/* His own shifts in his phone's calendar: where the shifts are, not a tab of Moi (ADR 0134, lot 1). */}
            <button
              type="button"
              className="my-plan__door"
              onClick={() => {
                setOpen({ kind: 'phone' });
              }}
            >
              Mes shifts dans mon téléphone
              <Icon name="next" size={16} />
            </button>
          </div>
        )}
        {open?.kind === 'phone' ? (
          <Dialog
            title="Mes shifts dans mon téléphone"
            lead="iPhone, Mac, Google Agenda"
            onClose={() => {
              setOpen(null);
            }}
          >
            <CalendarLinkBody words={SHIFT_LINK_WORDS} />
          </Dialog>
        ) : null}
        {open?.kind === 'dispos' && availability.data !== undefined ? (
          <AvailabilityPanel
            week={availability.data}
            onClose={() => {
              setOpen(null);
            }}
          />
        ) : null}
        {open?.kind === 'leave' && me !== null ? (
          <LeavePanel
            today={dayOf(now, me.timeZone)}
            timeZone={me.timeZone}
            memberId={me.id}
            onSwap={(shift, creatorName) => {
              setOpen({ kind: 'swap', shift, creatorName });
            }}
            onClose={() => {
              setOpen(null);
            }}
          />
        ) : null}
        {open?.kind === 'report' ? (
          <ReportPanel
            key={open.shiftId + (open.draft?.id ?? '')}
            shiftId={open.shiftId}
            draft={open.draft}
            from="/planning"
            zone={zone}
            onClose={() => {
              setOpen(null);
            }}
          />
        ) : null}
        {open?.kind === 'swap' ? (
          <SwapPanel
            shift={open.shift}
            creatorName={open.creatorName}
            zone={zone}
            onClose={() => {
              setOpen(null);
            }}
          />
        ) : null}
      </div>
    </Page>
  );
}

/** The shift under way, or the first one ahead; `null` when nothing is left. */
function nextOf(shifts: readonly Shift[], now: Date): Shift | null {
  return (
    shifts
      .filter((shift) => phaseOf(shift, now) !== 'past')
      .toSorted((a, b) => a.startsAt.localeCompare(b.startsAt))[0] ?? null
  );
}

/**
 * « Mes shifts » holds his shifts alone: the server's planning of a member also carries the shifts of the swaps that
 * touch him, a colleague's offered to him or his own given away (recette 05/11, CHAT-05). Those live in the exchanges.
 * Without his record (it could not be read), the planning stays as the server sends it.
 */
function mineOf(planning: Planning, me: Pick<TeamMember, 'id'> | null): Planning {
  if (me === null) return planning;
  return { ...planning, shifts: planning.shifts.filter((shift) => shift.memberId === me.id) };
}

/** The reader's open proposals by shift, with the colleague each one waits on. */
function offersOf(list: ShiftSwapList | undefined, me: TeamMember | null): ReadonlyMap<string, string[]> {
  const offers = new Map<string, string[]>();
  if (list === undefined || me === null) return offers;
  const names = namesOf(list);
  for (const swap of list.swapRequests) {
    if (swap.requesterId !== me.id || swap.status !== 'proposed') continue;
    offers.set(swap.shiftId, [...(offers.get(swap.shiftId) ?? []), names.member(swap.targetMemberId)]);
  }
  return offers;
}
