import type { Calendar, CalendarAgent, PlanningMember } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { Icon } from '../shell/Icon';

import {
  addMonths,
  agentRowLabel,
  calendarRows,
  cellWhoParts,
  cellWords,
  dayWords,
  minutesOn,
  monthLabel,
  daySharesOf,
  type DayShares,
  nameFor,
  shownOn,
  type CalendarCell,
  type CalendarRow,
  type CellShift,
} from './calendar';
import './calendar.css';
import { leftOf, phaseOf } from './model';
import { clockAt, dayNumber, lengthOf, longDay, rangeAt, shortDay, zonedInstant } from './time';
import { tinted } from './tints';
import { Axis, Track, windowOf, type Placed } from './track';

import { pillStatusLabel } from '@/agent/state';
import { creatorsOverviewQuery } from '@/creators/overview/api';
import { Avatar } from '@/shell/Avatar';
import { Shares } from '@/shell/answer/Answer';
import { Panel } from '@/shell/layout';
import { Empty, Failure } from '@/shell/states';

/**
 * The team's calendar (CR-12, ADR 0045 § 1, ADR 0048): every creator's créneaux, who is on each and the agent, read
 * only. The week is the grid of Équipe › Planning, one row per creator; the month a dot per créneau, a day opened in
 * detail. Everything the agent does is in its violet and in words; the state of a créneau is said by text or a
 * pattern, never by colour alone.
 */

export interface CalendarProps {
  readonly calendar: Calendar;
  readonly days: readonly string[];
  readonly today: string;
  readonly now: Date;
  /** The reader's own member id: their shifts read « Toi ». */
  readonly me: string | null;
  /** The member whose shifts stand out, picked in the legend. */
  readonly focus: string | null;
  readonly loading: boolean;
  /** The reader can fill a créneau (the agency): one ahead with nobody reads « à pourvoir », in amber. */
  readonly fill?: boolean;
}

/** The members by id, each with a colour (`tinted`). */
const membersOf = (calendar: Calendar): Map<string, PlanningMember> =>
  new Map(tinted(calendar.members).map((member) => [member.id, member]));

/** The agent's line under a creator's name, in its violet: what mode, what hours. */
function AgentLine({ row }: { row: CalendarRow }): JSX.Element | null {
  return row.agent === null ? null : <AgentLabel agent={row.agent} />;
}

/** The agent of a creator in its violet, by mode and hours: « IA automatique · 9 h – 1 h » (ADR 0048 § 2). */
export function AgentLabel({
  agent,
  quiet = false,
}: {
  agent: CalendarAgent;
  /** Only what she does and when: what holds her is said by the menu, once. */
  quiet?: boolean;
}): JSX.Element {
  // What runs for her, from her card as the bar's pill reads it (L01-03): a reader without the list keeps her mode.
  const overview = useQuery(creatorsOverviewQuery);
  const status = quiet
    ? null
    : overview.data?.find((card) => card.creatorId === agent.creatorId)?.agentStatus;
  const held = agent.mode !== 'stop' && pillStatusLabel(status) !== null;
  return (
    <span className="cal-agent" data-mode={agent.mode} data-held={held ? 'true' : undefined}>
      <span className="cal-agent__dot" aria-hidden="true" />
      {agentRowLabel(agent, status)}
    </span>
  );
}

/** One shift, read once: a shift across two créneaux is the same block. */
function shiftsOf(cells: readonly CalendarCell[]): readonly CellShift[] {
  return [
    ...new Map(
      cells
        .flatMap((cell) => cell.shifts)
        .map((shift) => [`${shift.memberId}|${shift.startsAt}|${shift.endsAt}`, shift]),
    ).values(),
  ];
}

/** Créneaux that follow each other and say the same, read as one stretch. */
interface Stretch {
  readonly kind: 'agent' | 'free';
  readonly from: number;
  to: number;
  /** It began before this minute: « maintenant – 0 h ». */
  readonly now: boolean;
}

function stretchesOf(cells: readonly CalendarCell[]): readonly Stretch[] {
  const stretches: Stretch[] = [];
  for (const cell of cells) {
    const kind = cell.aiAlone ? 'agent' : cell.toFill === null ? null : 'free';
    if (kind === null) continue;
    const from = kind === 'free' ? (cell.toFill?.open[0]?.from ?? cell.from.getTime()) : cell.from.getTime();
    const last = stretches.at(-1);
    if (last?.kind === kind && last.to === from) last.to = cell.to.getTime();
    else stretches.push({ kind, from, to: cell.to.getTime(), now: from > cell.from.getTime() });
  }
  return stretches;
}

/** A day of one creator, read only: who is on, at the height of their hours, and what nobody is on yet. */
function Day({
  cells,
  day,
  members,
  me,
  focus,
  zone,
  now,
}: {
  cells: readonly CalendarCell[];
  day: string;
  members: ReadonlyMap<string, PlanningMember>;
  me: string | null;
  focus: string | null;
  zone: string;
  now: Date;
}): JSX.Element {
  const window = windowOf(cells, day, zone);
  const within = (at: number): number => Math.min(Math.max(at, window.from), window.to);
  const blocks: Placed[] = shiftsOf(cells).map((shift) => {
    const member = members.get(shift.memberId);
    const phase = phaseOf(shift, now);
    const start = Date.parse(shift.startsAt);
    return {
      key: `${shift.memberId}-${shift.startsAt}`,
      from: within(start),
      to: within(Date.parse(shift.endsAt)),
      node: (
        <div
          className="sc-chip cal-chip"
          title={member === undefined ? undefined : nameFor(member, me)}
          data-phase={phase}
          data-mine={shift.memberId === me ? 'true' : undefined}
          data-muted={focus !== null && shift.memberId !== focus ? 'true' : undefined}
          style={member === undefined || member.color === null ? undefined : { '--sc-color': member.color }}
        >
          <span className="sc-chip__who">
            <span className="sc-chip__name">{nameFor(member, me)}</span>
          </span>
          <span className="sc-chip__hours nv-num">
            {/* Begun the day before: its hours come after « … ». */}
            {start < window.from ? '… ' : ''}
            {rangeAt(shift.startsAt, shift.endsAt, zone)}
          </span>
          {phase === 'live' ? <span className="sc-chip__left nv-num">{leftOf(shift, now)}</span> : null}
        </div>
      ),
    };
  });
  for (const one of stretchesOf(cells)) {
    const hours = one.now
      ? `maintenant – ${clockAt(new Date(one.to), zone)}`
      : rangeAt(new Date(one.from).toISOString(), new Date(one.to).toISOString(), zone);
    blocks.push({
      key: `${one.kind}-${String(one.from)}`,
      from: one.from,
      to: one.to,
      open: true,
      node: (
        <span className={one.kind === 'agent' ? 'cal-alone' : 'cal-free'}>
          {one.kind === 'agent' ? 'Lyah' : 'Libre'}
          <span className="cal-hours sc-track__hours nv-num">
            {!one.now && one.to - one.from >= 23 * 3_600_000 ? 'toute la journée' : hours}
          </span>
        </span>
      ),
    });
  }
  return (
    <>
      {/* What a screen reader hears, créneau by créneau; the blocks say the same to the eye. */}
      <span className="cal-sr">
        {cells.map((cell) => cellWords(cell, members, me, zone, now)).join(' ; ')}
      </span>
      <div aria-hidden="true">
        <Track window={window} blocks={blocks} now={now} zone={zone} />
      </div>
    </>
  );
}

/** The week: one row per creator on one scale of hours, as the agency's grid; one day at a time on a phone. */
export function TeamWeek({ calendar, days, today, now, me, focus, loading }: CalendarProps): JSX.Element {
  const zone = calendar.settings.timeZone;
  const rows = calendarRows(calendar, days, now);
  const members = membersOf(calendar);
  const [picked, setPicked] = useState<number | null>(null);
  const pickedIndex = picked ?? Math.max(0, days.indexOf(today));
  if (rows.length === 0) {
    return (
      <Empty title="Aucune créatrice à afficher.">
        Le planning apparaît dès qu’une créatrice a un compte.
      </Empty>
    );
  }
  return (
    <>
      <div className="sc-days" role="radiogroup" aria-label="Jour affiché">
        {days.map((day, index) => (
          <button
            key={day}
            type="button"
            role="radio"
            className="sc-days__one"
            aria-checked={index === pickedIndex}
            data-today={day === today ? 'true' : undefined}
            onClick={() => {
              setPicked(index);
            }}
          >
            <span className="sc-days__name">{shortDay(day).split(' ')[0]}</span>
            <span className="sc-days__num nv-num">{dayNumber(day)}</span>
          </button>
        ))}
      </div>
      <div
        className="sc-grid cal-grid nv-swap"
        key={days[0]}
        role="table"
        aria-label={`Planning de l’équipe, semaine du ${longDay(days[0] ?? today)}`}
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
              data-picked={index === pickedIndex ? 'true' : undefined}
              data-past={day < today ? 'true' : undefined}
            >
              <span className="sc-grid__dayname">{shortDay(day).split(' ')[0]}</span>
              <span className="sc-grid__daynum nv-num">{dayNumber(day)}</span>
            </span>
          ))}
        </div>
        {rows.map((row, rowIndex) => (
          <div
            key={row.creator.id}
            className="sc-grid__row sc-grid__row--scale sc-grid__row--read nv-enter"
            style={{ '--nv-i': rowIndex }}
            role="row"
          >
            <span className="sc-grid__account" role="rowheader">
              <Avatar
                className="sc-grid__face"
                kind="creator"
                name={row.creator.name}
                tint={null}
                size={32}
              />
              <span className="sc-grid__names">
                <span className="sc-grid__creator">{row.creator.name}</span>
                {row.creator.archived ? <span className="sc-grid__archived">archivée</span> : null}
                <AgentLine row={row} />
              </span>
              <Axis
                window={windowOf(row.days.get(days[0] ?? '') ?? null, days[0] ?? today, zone)}
                zone={zone}
              />
            </span>
            {days.map((day, index) => (
              <div
                key={day}
                className="sc-grid__cell"
                role="cell"
                data-today={day === today ? 'true' : undefined}
                data-picked={index === pickedIndex ? 'true' : undefined}
                data-past={day < today ? 'true' : undefined}
              >
                <Day
                  cells={row.days.get(day) ?? []}
                  day={day}
                  members={members}
                  me={me}
                  focus={focus}
                  zone={zone}
                  now={now}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

/**
 * The month: six weeks from the Monday of the 1st, one bar a day that says who answers: the reader's own hours first
 * for a chatter, the whole team for the agency; a day touched opens in detail below.
 */
export function TeamMonth({
  calendar,
  days,
  month,
  today,
  now,
  me,
  focus,
  loading,
  fill = false,
}: CalendarProps & { readonly month: string }): JSX.Element {
  const zone = calendar.settings.timeZone;
  const rows = calendarRows(calendar, days, now);
  const members = membersOf(calendar);
  const inMonth = (day: string): boolean => day.startsWith(month);
  const [opened, setOpened] = useState<string | null>(null);
  const shown = opened !== null && days.includes(opened) ? opened : null;
  return (
    <>
      <div
        className="cal-month nv-swap"
        key={month}
        role="table"
        aria-label={`Planning de l’équipe, ${monthLabel(month)}`}
        aria-busy={loading}
        data-loading={loading ? 'true' : undefined}
      >
        <div className="cal-month__head" role="row">
          {days.slice(0, 7).map((day) => (
            <span key={day} role="columnheader" className="cal-month__dayname">
              {shortDay(day).split(' ')[0]}
            </span>
          ))}
        </div>
        {[0, 1, 2, 3, 4, 5].map((week) => (
          <div key={week} className="cal-month__week" role="row">
            {days.slice(week * 7, week * 7 + 7).map((day) => {
              const said = dayWords(rows, day, me, fill);
              return (
                <div key={day} role="cell" className="cal-month__cell">
                  <button
                    type="button"
                    className="cal-day"
                    aria-label={`${longDay(day)} : ${said}`}
                    aria-pressed={shown === day}
                    data-out={inMonth(day) ? undefined : 'true'}
                    data-today={day === today ? 'true' : undefined}
                    data-past={day < today ? 'true' : undefined}
                    onClick={() => {
                      setOpened(shown === day ? null : day);
                    }}
                  >
                    <span className="cal-day__num nv-num">{dayNumber(day)}</span>
                    {/* An archived creator only on the days of her shifts: never a line of gaps (ADR 0071 § 2). */}
                    <DayBar
                      shares={daySharesOf(
                        rows.filter((row) => shownOn(row, day)).flatMap((row) => row.days.get(day) ?? []),
                        focus ?? (fill ? null : me),
                      )}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {shown === null ? null : (
        <DayDetail day={shown} rows={rows} members={members} me={me} zone={zone} now={now} fill={fill} />
      )}
    </>
  );
}

/** Hours nobody answers: the grey of what is missing, never amber once it is a total. */
const NOBODY = 'color-mix(in srgb, var(--nv-ink) 20%, var(--nv-surface-raised))';

/** What the agency's month says of a day, in the legend's words and colours. */
const DAY_PARTS = [
  { key: 'member', colour: 'var(--nv-ink)' },
  { key: 'others', colour: 'var(--nv-ink-faint)' },
  { key: 'agent', colour: 'var(--nv-agent)' },
  { key: 'nobody', colour: NOBODY },
] as const;

/** One bar a day: who answers, over every creator. The button around it says it in words. */
function DayBar({ shares }: { shares: DayShares }): JSX.Element {
  const minutes = { ...shares, others: shares.team - shares.member };
  return (
    <span className="cal-day__bar" aria-hidden="true">
      {DAY_PARTS.map((part) =>
        minutes[part.key] === 0 ? null : (
          <i key={part.key} style={{ '--_c': part.colour, flexGrow: minutes[part.key] }} />
        ),
      )}
    </span>
  );
}

/** The month in words under it: three colours, and a member singled out when one is. */
function MonthKeys({ member }: { member: string | null }): JSX.Element {
  const words = {
    member: member ?? 'L’équipe',
    others: 'Le reste de l’équipe',
    agent: 'Lyah',
    nobody: 'Personne',
  };
  return (
    <div className="cal-legend">
      <p className="cal-legend__keys">
        {DAY_PARTS.filter((part) => part.key !== 'others' || member !== null).map((part) => (
          <span key={part.key} className="cal-legend__key">
            <i className="cal-legend__part" style={{ '--_c': part.colour }} aria-hidden="true" />
            {words[part.key]}
          </span>
        ))}
      </p>
    </div>
  );
}

/**
 * A day of the month in detail: each creator, each créneau, who is on it, what is left to fill and the agent, in
 * words, as the week says them (recette EQU-02).
 */
function DayDetail({
  day,
  rows,
  members,
  me,
  zone,
  now,
  fill,
}: {
  day: string;
  rows: readonly CalendarRow[];
  members: ReadonlyMap<string, PlanningMember>;
  me: string | null;
  zone: string;
  now: Date;
  fill: boolean;
}): JSX.Element {
  return (
    <section className="cal-detail nv-swap" key={day} aria-labelledby="cal-detail-title">
      <h3 id="cal-detail-title" className="nv-h3 cal-detail__title">
        {longDay(day)}
      </h3>
      {rows
        .filter((row) => shownOn(row, day))
        .map((row) => (
          <div key={row.creator.id} className="cal-detail__creator">
            <p className="cal-detail__name">
              {row.creator.name}
              {row.creator.archived ? <span className="sc-grid__archived">archivée</span> : null}
              <AgentLine row={row} />
            </p>
            <ul className="cal-detail__slots">
              {(row.days.get(day) ?? []).map((cell) => (
                <li key={cell.from.getTime()} className="cal-detail__slot">
                  <span className="cal-detail__range nv-num">
                    {rangeAt(cell.from.toISOString(), cell.to.toISOString(), zone)}
                  </span>
                  <span className="cal-detail__who">
                    {cellWhoParts(cell, members, me, zone, now, fill).map((part, index) =>
                      part.unheld ? (
                        // Keyed by place: the same words may come twice in a créneau.
                        <span key={index} className="cal-detail__unheld">
                          {part.text}
                        </span>
                      ) : (
                        part.text
                      ),
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </section>
  );
}

/** The team under a chatter's calendar: a touch brings a member's shifts forward (44 px on a phone). */
function MemberChoice({
  calendar,
  me,
  focus,
  onFocus,
}: {
  calendar: Calendar;
  me: string | null;
  focus: string | null;
  onFocus: (memberId: string | null) => void;
}): JSX.Element | null {
  const members = [...membersOf(calendar).values()].toSorted((a, b) =>
    a.id === me ? -1 : b.id === me ? 1 : a.displayName.localeCompare(b.displayName, 'fr'),
  );
  if (members.length < 2) return null;
  return (
    <div className="cal-legend">
      <div className="cal-legend__members" role="group" aria-label="Suivre un membre">
        {members.map((member) => (
          <button
            key={member.id}
            type="button"
            className="nv-chip"
            aria-pressed={focus === member.id}
            onClick={() => {
              onFocus(focus === member.id ? null : member.id);
            }}
          >
            {nameFor(member, me)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** « Toi : 12 h en novembre », the reader's hours in the month shown, at the agency's hour. */
export function MyMonthHours({
  calendar,
  me,
  month,
}: {
  calendar: Calendar;
  me: string | null;
  month: string;
}): JSX.Element | null {
  if (me === null) return null;
  const zone = calendar.settings.timeZone;
  const minutes = minutesOn(
    calendar.shifts,
    me,
    zonedInstant(`${month}-01`, 0, zone),
    zonedInstant(`${addMonths(month, 1)}-01`, 0, zone),
  );
  return (
    <p className="cal-mine nv-num">
      Toi : {minutes === 0 ? 'aucun shift' : lengthOf(minutes * 60_000)} en {monthLabel(month).split(' ')[0]}
    </p>
  );
}

/** ‹ novembre 2026 › and back to this month. */
export function MonthNav({
  month,
  thisMonth,
  onMonth,
}: {
  month: string;
  thisMonth: string;
  onMonth: (month: string) => void;
}): JSX.Element {
  return (
    <div className="sc-week" role="group" aria-label="Mois">
      <button
        type="button"
        className="sc-arrow"
        aria-label="Mois précédent"
        title="Mois précédent"
        onClick={() => {
          onMonth(addMonths(month, -1));
        }}
      >
        <Icon name="back" />
      </button>
      <p className="sc-week__label cal-month__label nv-swap" key={month} aria-live="polite">
        {monthLabel(month)}
      </p>
      <button
        type="button"
        className="sc-arrow"
        aria-label="Mois suivant"
        title="Mois suivant"
        onClick={() => {
          onMonth(addMonths(month, 1));
        }}
      >
        <Icon name="next" />
      </button>
      {month === thisMonth ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm sc-week__back nv-swap"
          onClick={() => {
            onMonth(thisMonth);
          }}
        >
          Ce mois-ci
        </button>
      )}
    </div>
  );
}

/**
 * The team's calendar in its panel, as a Planning shows it: read, failed (said, with a retry), loading, or the week
 * or the month with its legend.
 */
export function TeamPanel({
  calendar,
  failed,
  onRetry,
  days,
  month,
  today,
  now,
  me,
  focus,
  onFocus,
  fill = false,
  creatorId = null,
}: {
  calendar: UseQueryResult<Calendar>;
  /** What the calendar waits on could not be read (the agency's hour, with the planning). */
  failed: boolean;
  onRetry: () => void;
  days: readonly string[];
  /** The month shown (`YYYY-MM`), `null` for the week. */
  month: string | null;
  today: string;
  now: Date;
  me: string | null;
  focus: string | null;
  onFocus: (memberId: string | null) => void;
  /** The agency reads « à pourvoir » where a chatter reads « Libre ». */
  fill?: boolean;
  /** The one creator shown, picked in the filters; `null` for all. */
  creatorId?: string | null;
}): JSX.Element {
  const read = calendar.data;
  const data =
    read === undefined || creatorId === null
      ? read
      : { ...read, creators: read.creators.filter((creator) => creator.id === creatorId) };
  if ((calendar.isError && data === undefined) || failed) {
    return <Failure onRetry={onRetry} />;
  }
  if (data === undefined) {
    return (
      <Panel>
        <div className="sc-skeleton sc-skeleton--grid" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
      </Panel>
    );
  }
  const props = {
    calendar: data,
    days,
    today,
    now,
    me,
    focus,
    fill,
    loading: calendar.isFetching && calendar.isPlaceholderData,
  };
  // The month singles out the member followed, else the chatter who reads it.
  const singled = data.members.find((member) => member.id === (focus ?? (fill ? null : me)));
  return (
    <Panel className="sc-grid-panel">
      {month === null ? (
        <TeamWeek {...props} />
      ) : (
        <>
          <div className="cal-month__top">
            <MyMonthHours calendar={data} me={me} month={month} />
          </div>
          <TeamMonth {...props} month={month} />
        </>
      )}
      {month === null ? null : <MonthKeys member={singled === undefined ? null : nameFor(singled, me)} />}
      {fill ? null : <MemberChoice calendar={data} me={me} focus={focus} onFocus={onFocus} />}
    </Panel>
  );
}

/** Minutes as the panels say them: « 12 h », « 7 h 30 », « 0 h ». */
const hoursOf = (minutes: number): string => (minutes === 0 ? '0\u00a0h' : lengthOf(minutes * 60_000));

/**
 * What the agency reads beside the calendar (ADR 0045 § 2, ADR 0048 § 3): each member's planned hours over the
 * period shown, and how each account is covered, by a chatter with the agent, a chatter alone, the agent alone or
 * nobody. Every figure is said in words; the bars only repeat them.
 */
export function AgencyLoad({
  calendar,
  period,
  focus,
  onFocus,
}: {
  calendar: Calendar;
  /** « cette semaine », « en novembre ». */
  period: string;
  focus: string | null;
  /** A touch brings a member's shifts forward in the calendar above, another lets go. */
  onFocus: (memberId: string | null) => void;
}): JSX.Element | null {
  const agency = calendar.agency;
  if (agency === null) return null;
  const members = membersOf(calendar);
  const load = agency.workload.toSorted((a, b) => b.minutes - a.minutes);
  const most = Math.max(1, ...load.map((one) => one.minutes));
  const accounts = new Map(agency.accounts.map((account) => [account.id, account]));
  return (
    <div className="cal-agency">
      <section className="nv-plate cal-load" aria-labelledby="cal-load-title">
        <h2 id="cal-load-title" className="nv-h3 cal-agency__title">
          Qui fait combien <span className="cal-agency__period">{period}</span>
        </h2>
        {load.length === 0 ? (
          <p className="cal-agency__empty">Aucun shift planifié.</p>
        ) : (
          <ul className="cal-load__list">
            {load.map((one) => (
              <li key={one.memberId}>
                <button
                  type="button"
                  className="cal-load__one"
                  aria-pressed={one.memberId === focus}
                  data-muted={focus !== null && one.memberId !== focus ? 'true' : undefined}
                  onClick={() => {
                    onFocus(one.memberId === focus ? null : one.memberId);
                  }}
                >
                  <span className="cal-load__name">
                    {members.get(one.memberId)?.displayName ?? 'Un membre'}
                  </span>
                  <span className="cal-load__hours nv-num">{hoursOf(one.minutes)}</span>
                  <span className="cal-load__bar" aria-hidden="true">
                    <i style={{ width: `${String((one.minutes / most) * 100)}%` }} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="nv-plate cal-cover" aria-labelledby="cal-cover-title">
        <h2 id="cal-cover-title" className="nv-h3 cal-agency__title">
          Quand quelqu’un répond <span className="cal-agency__period">{period}</span>
        </h2>
        {/* Its words when there is no account, as the load has its own (recette EQP-12). */}
        {agency.coverage.length === 0 ? (
          <p className="cal-agency__empty">Aucun compte à couvrir.</p>
        ) : (
          <ul className="cal-cover__list">
            {agency.coverage.map((one) => {
              const account = accounts.get(one.platformAccountId);
              const name = account?.creatorName ?? 'Un compte';
              return (
                <li key={one.platformAccountId} className="cal-cover__one">
                  <p className="cal-cover__name">{name}</p>
                  <Shares
                    label={name}
                    format={hoursOf}
                    parts={[
                      {
                        key: 'chatter',
                        label: 'Un chatteur',
                        value: one.withAgent + one.chatterAlone,
                        colour: 'var(--nv-ink)',
                        ...(one.withAgent === 0 ? {} : { note: `dont ${hoursOf(one.withAgent)} avec Lyah` }),
                      },
                      {
                        key: 'agent',
                        label: 'Lyah',
                        value: one.agentAlone,
                        colour: 'var(--nv-agent)',
                        note: 'sans chatteur',
                      },
                      {
                        key: 'nobody',
                        label: 'Personne',
                        value: one.nobody,
                        colour: NOBODY,
                      },
                    ]}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
