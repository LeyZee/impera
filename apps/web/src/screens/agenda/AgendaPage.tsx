import {
  type CreatorAccountShift,
  type CreatorAgenda,
  type CreatorSuggestion,
  type CreatorTask,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState, type JSX, type ReactNode } from 'react';

import { AddDialog, type AddPreset } from './AddDialog';
import { DayCard } from './DayCard';
import { DayView } from './DayView';
import { FreshnessNote } from './FreshnessNote';
import { HerWeekList } from './HerWeekList';
import { MonthView } from './MonthView';
import { PhoneDialog } from './PhoneDialog';
import { RepliesCard } from './ReplyLines';
import { SuggestionDialog, UndatedSuggestions } from './SuggestionCard';
import { DeclineDialog, PlaceDialog } from './SuggestionDialogs';
import { TaskDialog } from './TaskDialog';
import { WeekCard } from './WeekCard';
import { tickTask, useAgenda, useFlushOnReconnect, useWithPending, type Flushed } from './api';
import { monthLabel, monthOf, monthRange } from './grid';
import { listMonday } from './her-week-list';
import { shiftRangeOf, useRepliesShown } from './replies';
import { useWide } from './useWide';
import { useCreatorWeek } from './week-api';
import './agenda.css';

import { lookAgainAtHerCase } from '@/rewards/api';
import { useCreatorShifts } from '@/scheduling/api';
import { addDays, dayOf, longDay, mondayOf, readerZone, weekLabel, weekOf } from '@/scheduling/time';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader } from '@/shell/layout';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

export type AgendaView = 'day' | 'week' | 'month';

const NO_SHIFTS: readonly CreatorAccountShift[] = [];

/**
 * On her phone her week is a list and there is no month; on a computer, Semaine is a grid of hours, and Mois. The same
 * words on both (CRE-21).
 */
const PHONE_VIEWS: readonly (readonly [AgendaView, string])[] = [
  ['day', 'Jour'],
  ['week', 'Semaine'],
];
const WIDE_VIEWS: readonly (readonly [AgendaView, string])[] = [
  ['day', 'Jour'],
  ['week', 'Semaine'],
  ['month', 'Mois'],
];

const STEP: Record<AgendaView, readonly [string, string]> = {
  day: ['Jour précédent', 'Jour suivant'],
  week: ['Semaine précédente', 'Semaine suivante'],
  month: ['Mois précédent', 'Mois suivant'],
};

/** What is open over the agenda: one dialog at a time. */
type Open =
  | { readonly kind: 'add'; readonly preset: AddPreset }
  | { readonly kind: 'task'; readonly task: CreatorTask; readonly day: string }
  | { readonly kind: 'decline'; readonly suggestion: CreatorSuggestion }
  | { readonly kind: 'place'; readonly suggestion: CreatorSuggestion }
  | { readonly kind: 'suggestion'; readonly suggestion: CreatorSuggestion }
  | { readonly kind: 'phone' }
  | null;

/**
 * Agenda, the creator's (CR-05, ADR 0042 § 3 and § 8): her day, tasks first; her week as a list on her phone, as a
 * grid of hours on a computer, where a drag creates or moves a task; her month on a computer. Only two words: a tâche
 * and a dispo. She ticks offline; her phone sends it back online. The agency only suggests: she accepts or says « Non
 * merci ». Read in her zone, the one the server answers with.
 */
export function AgendaPage({
  day,
  view,
  onDay,
  onView,
  orders = null,
}: {
  /** The day shown, `null` for today. */
  day: string | null;
  view: AgendaView;
  onDay: (day: string | null) => void;
  onView: (view: AgendaView) => void;
  /** Her fans' orders, a line under her week that leads to them. */
  orders?: ReactNode;
}): JSX.Element {
  const client = useQueryClient();
  const wide = useWide();
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const today = dayOf(new Date(), readerZone());
  const shown = day ?? today;
  // Mois is a computer's: on her phone, the same link shows her week.
  const seen: AgendaView = view === 'month' && !wide ? 'week' : view;
  // Her week, on her Sunday, is the one that comes (constat M2 du 06/12), today on top of it.
  const monday = seen === 'week' ? listMonday(shown, today, day !== null) : mondayOf(shown);
  const views = wide ? WIDE_VIEWS : PHONE_VIEWS;
  const range =
    seen === 'month'
      ? monthRange(shown)
      : { from: today < monday && addDays(today, 1) === monday ? today : monday, to: addDays(monday, 6) };
  const read = useAgenda(range.from, range.to);
  const { agenda, waiting } = useWithPending(read.data);
  // « Qui répond à tes fans » (CR-05 c3): the shifts of her accounts, a layer she can hide on this device.
  const [repliesShown, setRepliesShown] = useRepliesShown();
  const shiftsRead = useCreatorShifts(
    agenda !== undefined && repliesShown ? shiftRangeOf(range, agenda.timeZone) : null,
  );
  const shifts = repliesShown ? (shiftsRead.data ?? NO_SHIFTS) : NO_SHIFTS;

  const onSent = useCallback(({ refused, expired }: Flushed) => {
    if (expired)
      setNotice('Ta session a expiré : reconnecte-toi, et tes coches faites hors ligne partiront ensuite.');
    else if (refused > 0)
      setNotice(
        refused === 1
          ? 'Une coche faite hors ligne n’a pas pu compter : la tâche a changé, ou elle date de trop longtemps.'
          : `${String(refused)} coches faites hors ligne n’ont pas pu compter : les tâches ont changé, ou elles datent de trop longtemps.`,
      );
  }, []);
  useFlushOnReconnect(onSent);

  const tick = (task: CreatorTask, on: boolean, onDayOf: string): void => {
    void tickTask(client, task, onDayOf, on).then((flushed) => {
      onSent(flushed);
      // A tick may earn her something: her case is read again once the game has looked (CRE-06).
      if (on) lookAgainAtHerCase(client);
    });
  };

  const step = (forward: boolean): void => {
    const sign = forward ? 1 : -1;
    if (seen === 'month') onDay(monthOf(shown, sign));
    else if (seen === 'week') onDay(addDays(monday, 7 * sign));
    else onDay(addDays(shown, sign));
  };

  const herToday = agenda?.today ?? today;
  // While her week waits for « C'est bon pour moi », that is the screen's one neon (Design, 10/12).
  const weekRead = useCreatorWeek(monday);
  const weekAsks = seen === 'week' && weekRead.data?.toAccept === true;

  return (
    <Page className="ag-page">
      <PageHeader
        title="Semaine"
        actions={
          // Unread (loading or the server silent), « Ajouter » cannot work: off, and not the screen's neon, so that the
          // eye goes to « Réessayer » (ETA-23).
          <button
            type="button"
            className={agenda === undefined || weekAsks ? 'nv-btn nv-btn--soft' : 'nv-btn nv-btn--neon'}
            disabled={agenda === undefined}
            onClick={() => {
              setOpen({ kind: 'add', preset: { day: shown } });
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="ag-icon">
              <path d="M8 3v10M3 8h10" />
            </svg>
            Ajouter
          </button>
        }
        controls={
          <div className="ag-bar">
            <div
              className="nv-seg nv-glass nv-glass--thin ag-views"
              role="radiogroup"
              aria-label="Affichage"
              style={{
                '--nv-seg-count': views.length,
                '--nv-seg-index': views.findIndex(([one]) => one === seen),
              }}
            >
              <span className="nv-seg__thumb nv-glass nv-glass--thin" aria-hidden="true" />
              {views.map(([one, label]) => (
                <button
                  key={one}
                  type="button"
                  role="radio"
                  className="nv-seg__opt"
                  aria-checked={one === seen}
                  onClick={() => {
                    onView(one);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {/* Its place is kept on today too, hidden: nothing moves under her thumb (CRE-20). */}
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm ag-today"
              data-away={shown === herToday ? undefined : 'true'}
              aria-hidden={shown === herToday ? true : undefined}
              tabIndex={shown === herToday ? -1 : undefined}
              onClick={() => {
                onDay(null);
              }}
            >
              Aujourd’hui
            </button>
            <div className="ag-nav">
              <button
                type="button"
                className="ag-arrow"
                aria-label={STEP[seen][0]}
                onClick={() => {
                  step(false);
                }}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true" className="ag-icon">
                  <path d="m10 3-5 5 5 5" />
                </svg>
              </button>
              <p className="ag-nav__label" aria-live="polite">
                {seen === 'day' ? longDay(shown) : seen === 'month' ? monthLabel(shown) : weekLabel(monday)}
              </p>
              <button
                type="button"
                className="ag-arrow"
                aria-label={STEP[seen][1]}
                onClick={() => {
                  step(true);
                }}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true" className="ag-icon">
                  <path d="m6 3 5 5-5 5" />
                </svg>
              </button>
            </div>
          </div>
        }
      />
      <FreshnessNote read={read} from={range.from} to={range.to} waiting={waiting} />
      {view === 'month' && !wide ? (
        <p className="ag-updating">Le mois se voit sur un ordinateur : voici ta semaine.</p>
      ) : null}
      {notice === null ? null : (
        <p className="ag-notice" role="status">
          {notice}
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm"
            onClick={() => {
              setNotice(null);
            }}
          >
            OK
          </button>
        </p>
      )}
      {agenda === undefined ? (
        read.isError ? (
          <Failure
            onRetry={() => {
              void read.refetch();
            }}
          />
        ) : (
          <Skeleton label="Chargement de ton agenda…">
            <SkeletonCard lines={5} height={320} />
          </Skeleton>
        )
      ) : seen === 'week' ? (
        // « Ta semaine »: one list of everything asked of her, by day (maquette « Sa semaine », 06/12).
        <>
          <UndatedSuggestions
            agenda={agenda}
            onDecline={(suggestion) => {
              setOpen({ kind: 'decline', suggestion });
            }}
            onPlace={(suggestion) => {
              setOpen({ kind: 'place', suggestion });
            }}
          />
          <HerWeekList
            agenda={agenda}
            monday={monday}
            today={herToday}
            wide={wide}
            onTick={tick}
            onTask={(task, onDayOf) => {
              setOpen({ kind: 'task', task, day: onDayOf });
            }}
            onSuggestion={(suggestion) => {
              setOpen({ kind: 'suggestion', suggestion });
            }}
            onBonus={() => {
              onDay(null);
              onView('day');
            }}
          />
        </>
      ) : (
        <>
          {/* Her day first, what she posts today; then her week of shooting, once the agency sent it: above the
              day and the month (ADR 0140). */}
          <DayCard />
          <WeekCard monday={monday} zone={agenda.timeZone} today={herToday} />
          <Views
            agenda={agenda}
            view={seen}
            wide={wide}
            day={shown}
            monday={monday}
            onDay={onDay}
            onView={onView}
            onTick={tick}
            onOpen={setOpen}
            shifts={shifts}
          />
        </>
      )}
      {agenda === undefined ? null : (
        <div className="ag-beside">
          {/* The month says it by day already, a dot and its names. */}
          {seen === 'month' ? null : (
            <RepliesCard
              shifts={shifts}
              days={seen === 'day' ? [shown] : weekOf(monday).filter((one) => one >= herToday)}
              today={herToday}
              zone={agenda.timeZone}
              onHide={() => {
                setRepliesShown(false);
              }}
            />
          )}
          <ul className="nv-plate ag-doors">
            {orders === null ? null : <li>{orders}</li>}
            {repliesShown && !(seen === 'month' && shifts.length > 0) ? null : (
              <li>
                <button
                  type="button"
                  className="ag-door"
                  onClick={() => {
                    setRepliesShown(!repliesShown);
                  }}
                >
                  {repliesShown ? 'Masquer qui répond à tes fans' : 'Voir qui répond à tes fans'}
                </button>
              </li>
            )}
            <li>
              <button
                type="button"
                className="ag-door"
                onClick={() => {
                  setOpen({ kind: 'phone' });
                }}
              >
                Mon agenda dans mon téléphone
                <Icon name="next" />
              </button>
            </li>
          </ul>
        </div>
      )}
      {agenda === undefined || open === null ? null : (
        <Dialogs
          agenda={agenda}
          open={open}
          onOpen={setOpen}
          onClose={() => {
            setOpen(null);
          }}
          onNotice={setNotice}
          onTick={tick}
          onShowDay={(one) => {
            if (one !== shown) onDay(one === today ? null : one);
          }}
        />
      )}
    </Page>
  );
}

function Views({
  agenda,
  view,
  wide,
  day,
  monday,
  onDay,
  onView,
  onTick,
  onOpen,
  shifts,
}: {
  agenda: CreatorAgenda;
  view: AgendaView;
  wide: boolean;
  day: string;
  monday: string;
  onDay: (day: string | null) => void;
  onView: (view: AgendaView) => void;
  onTick: (task: CreatorTask, on: boolean, day: string) => void;
  onOpen: (open: Open) => void;
  /** Her accounts' shifts, empty while the layer is hidden. */
  shifts: readonly CreatorAccountShift[];
}): JSX.Element {
  const actions = {
    onTick,
    onTask: (task: CreatorTask, onDayOf: string) => {
      onOpen({ kind: 'task', task, day: onDayOf });
    },
    onAdd: (preset: AddPreset) => {
      onOpen({ kind: 'add', preset });
    },
    onDecline: (suggestion: CreatorSuggestion) => {
      onOpen({ kind: 'decline', suggestion });
    },
    onPlace: (suggestion: CreatorSuggestion) => {
      onOpen({ kind: 'place', suggestion });
    },
  };
  const openDay = (one: string): void => {
    onDay(one);
    onView('day');
  };
  if (view === 'day')
    return (
      <DayView
        agenda={agenda}
        day={day}
        monday={monday}
        wide={wide}
        onDay={onDay}
        onSuggestion={(suggestion) => {
          onOpen({ kind: 'suggestion', suggestion });
        }}
        {...actions}
      />
    );
  return <MonthView agenda={agenda} day={day} shifts={shifts} onOpenDay={openDay} />;
}

function Dialogs({
  agenda,
  open,
  onOpen,
  onClose,
  onNotice,
  onTick,
  onShowDay,
}: {
  agenda: CreatorAgenda;
  open: NonNullable<Open>;
  onOpen: (open: Open) => void;
  onClose: () => void;
  onNotice: (notice: string) => void;
  onTick: (task: CreatorTask, on: boolean, day: string) => void;
  /** Goes to a day, the one of a task just added (recette MOD-13). */
  onShowDay: (day: string) => void;
}): JSX.Element {
  switch (open.kind) {
    case 'add':
      return <AddDialog zone={agenda.timeZone} preset={open.preset} onClose={onClose} onAdded={onShowDay} />;
    case 'task':
      return (
        <TaskDialog
          agenda={agenda}
          task={open.task}
          day={open.day}
          onClose={onClose}
          onNotice={onNotice}
          onTick={onTick}
        />
      );
    case 'suggestion':
      return (
        <SuggestionDialog
          agenda={agenda}
          suggestion={open.suggestion}
          onClose={onClose}
          onDecline={(suggestion) => {
            onOpen({ kind: 'decline', suggestion });
          }}
          onPlace={(suggestion) => {
            onOpen({ kind: 'place', suggestion });
          }}
        />
      );
    case 'phone':
      return <PhoneDialog onClose={onClose} />;
    case 'decline':
      return <DeclineDialog suggestion={open.suggestion} onClose={onClose} onNotice={onNotice} />;
    case 'place':
      return (
        <PlaceDialog
          zone={agenda.timeZone}
          suggestion={open.suggestion}
          onClose={onClose}
          onNotice={onNotice}
        />
      );
  }
}
