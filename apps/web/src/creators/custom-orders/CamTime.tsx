import { CUSTOM_MINUTES_MAX, type CreatorId, type CustomOrderView } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { agreeCamTime, customOrdersProblem, customOrdersQueryKey } from './api';

import { DayField, NO_SUCH_DAY } from '@/scheduling/DayField';
import { TimeField, useUnreadableTimes } from '@/scheduling/TimeField';
import { clockOf, dayOf, dayWordOf, minuteOf, zonedInstant } from '@/scheduling/time';

/** The hour the form opens on when the cam has none: a typed one replaces it. */
const EVENING = 21 * 60;

/**
 * « Heure convenue » of a paid cam (Charles 23/12/2026): the owner types the day and the hour agreed with him and with
 * her, where no dispo cam had room, after he missed it, or to move it. In her time, said back in full on the button
 * before it is kept. Her agenda, her reminder, the chatter's panel and Lyah then read it as any booked cam.
 */
export function CamTime({
  creatorId,
  order,
  zone,
}: {
  creatorId: CreatorId;
  order: CustomOrderView;
  zone: string;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  if (open)
    return (
      <CamTimeForm
        creatorId={creatorId}
        order={order}
        zone={zone}
        onClose={() => {
          setOpen(false);
        }}
      />
    );
  return (
    <button
      type="button"
      className={`nv-btn nv-btn--sm cso-time__open ${order.cam === null ? 'nv-btn--neon' : 'nv-btn--soft'}`}
      onClick={() => {
        setOpen(true);
      }}
    >
      {order.cam === null ? 'Noter l’heure convenue' : 'Changer l’heure'}
    </button>
  );
}

function CamTimeForm({
  creatorId,
  order,
  zone,
  onClose,
}: {
  creatorId: CreatorId;
  order: CustomOrderView;
  zone: string;
  onClose: () => void;
}): JSX.Element {
  const queryClient = useQueryClient();
  const id = useId();
  const today = dayOf(new Date(), zone);
  const [day, setDay] = useState(order.cam === null ? '' : dayOf(order.cam.startsAt, zone));
  const [minute, setMinute] = useState(order.cam === null ? EVENING : minuteOf(order.cam.startsAt, zone));
  const [minutes, setMinutes] = useState('');
  const [dayFault, setDayFault] = useState<'none' | 'unreadable' | 'no_such_day'>('none');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { unreadable, onUnreadable } = useUnreadableTimes();

  const lasts = order.minutes ?? (/^\d{1,3}$/u.test(minutes.trim()) ? Number(minutes) : 0);
  const ready = day !== '' && dayFault === 'none' && !unreadable && lasts >= 1 && lasts <= CUSTOM_MINUTES_MAX;
  const startsAt = day === '' ? null : zonedInstant(day, minute, zone);

  const save = async (at: Date): Promise<void> => {
    setBusy(true);
    setProblem(null);
    try {
      await agreeCamTime(creatorId, order.id, {
        startsAt: at.toISOString(),
        ...(order.minutes === null && { minutes: lasts }),
      });
      await queryClient.invalidateQueries({ queryKey: customOrdersQueryKey(creatorId) });
      onClose();
    } catch (error) {
      setProblem(customOrdersProblem(error));
      setBusy(false);
    }
  };

  return (
    <form
      className="cso-time"
      aria-label={`Heure convenue avec ${order.fanName}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !busy && startsAt !== null) void save(startsAt);
      }}
    >
      <div className="cso-time__fields">
        <div className="cso-time__field">
          <label htmlFor={`${id}-day`}>Jour</label>
          <DayField
            id={`${id}-day`}
            value={day}
            today={today}
            autofocus
            disabled={busy}
            describedBy={`${id}-hint`}
            onChange={(next) => {
              setDay(next);
              setProblem(null);
            }}
            onUnreadable={(is, noSuchDay) => {
              setDayFault(!is ? 'none' : noSuchDay ? 'no_such_day' : 'unreadable');
            }}
          />
        </div>
        <div className="cso-time__field">
          <span aria-hidden="true">Heure</span>
          <TimeField
            value={minute}
            label="Heure"
            spoken
            disabled={busy}
            onChange={(next) => {
              setMinute(next);
              setProblem(null);
            }}
            onUnreadable={onUnreadable}
          />
        </div>
        {order.minutes === null ? (
          <div className="cso-time__field">
            <label htmlFor={`${id}-minutes`}>Durée (min)</label>
            <input
              id={`${id}-minutes`}
              className="nv-field__control nv-glass nv-num"
              inputMode="numeric"
              autoComplete="off"
              maxLength={3}
              value={minutes}
              disabled={busy}
              onChange={(event) => {
                setMinutes(event.target.value);
              }}
            />
          </div>
        ) : null}
      </div>
      <p className="cso-time__hint" id={`${id}-hint`}>
        {dayFault === 'no_such_day'
          ? NO_SUCH_DAY
          : unreadable
            ? 'Écris l’heure comme 21 h 30.'
            : 'L’heure chez elle, convenue avec elle et avec lui.'}
      </p>
      {problem === null ? null : (
        <p className="ps-error cso-problem" role="alert">
          {problem}
        </p>
      )}
      <div className="cso-time__gestures">
        <button type="submit" className="nv-btn nv-btn--neon nv-btn--sm" disabled={!ready || busy}>
          {ready && startsAt !== null
            ? `Noter ${dayWordOf(startsAt.toISOString(), zone, today).toLocaleLowerCase('fr')} à ${clockOf(minuteOf(startsAt, zone))}`
            : 'Noter l’heure'}
        </button>
        <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" disabled={busy} onClick={onClose}>
          Fermer
        </button>
      </div>
    </form>
  );
}
