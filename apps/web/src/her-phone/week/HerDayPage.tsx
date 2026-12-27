import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { HerBackHead } from '../parts';
import { say } from '../store';

import { addDays, dayOf, mondayOf, readerZone } from '@/scheduling/time';
import { Dialogs, type Open } from '@/screens/agenda/AgendaPage';
import { DayView } from '@/screens/agenda/DayView';
import { FreshnessNote } from '@/screens/agenda/FreshnessNote';
import '@/screens/agenda/agenda.css';
import { tickTask, useAgenda, useWithPending } from '@/screens/agenda/api';
import { Page } from '@/shell/layout';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

/**
 * One of her days hour by hour, opened from her week: her programme, the hours she opened to the agency or to a cam,
 * and a free time touched to put something there. The same view as a computer's Jour.
 */
export function HerDayPage({ day: asked }: { day: string | null }): JSX.Element {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [open, setOpen] = useState<Open>(null);
  const today = dayOf(new Date(), readerZone());
  const day = asked ?? today;
  const monday = mondayOf(day);
  const sunday = addDays(monday, 6);
  const read = useAgenda(monday, sunday);
  const { agenda, waiting } = useWithPending(read.data);
  const onDay = (next: string | null): void => {
    void navigate({
      to: '/semaine',
      search: { vue: 'jour', ...(next === null || next === today ? {} : { jour: next }) },
      replace: true,
    });
  };
  const onTick = (task: Parameters<typeof tickTask>[1], on: boolean, when: string): void => {
    void tickTask(client, task, when, on);
  };
  return (
    <Page className="hp-page ag-page">
      <HerBackHead title={day === today ? 'Aujourd’hui' : 'Ta journée'} to="/semaine" />
      <FreshnessNote read={read} from={monday} to={sunday} waiting={waiting} />
      {agenda === undefined ? (
        read.isError ? (
          <Failure
            onRetry={() => {
              void read.refetch();
            }}
          />
        ) : (
          <Skeleton label="Chargement de ta journée…">
            <SkeletonCard lines={5} height={320} />
          </Skeleton>
        )
      ) : (
        <>
          <DayView
            agenda={agenda}
            day={day}
            monday={monday}
            wide={false}
            onDay={onDay}
            onTick={onTick}
            onTask={(task, when) => {
              setOpen({ kind: 'task', task, day: when });
            }}
            onAdd={(preset) => {
              setOpen({ kind: 'add', preset });
            }}
            onDecline={(suggestion) => {
              setOpen({ kind: 'decline', suggestion });
            }}
            onPlace={(suggestion) => {
              setOpen({ kind: 'place', suggestion });
            }}
            onSuggestion={(suggestion) => {
              setOpen({ kind: 'suggestion', suggestion });
            }}
          />
          {open === null ? null : (
            <Dialogs
              agenda={agenda}
              open={open}
              onOpen={setOpen}
              onClose={() => {
                setOpen(null);
              }}
              onNotice={say}
              onTick={onTick}
              onShowDay={onDay}
            />
          )}
        </>
      )}
    </Page>
  );
}
