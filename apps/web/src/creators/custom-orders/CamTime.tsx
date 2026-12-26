import { CUSTOM_MINUTES_MAX, type CreatorId, type CustomOrderView } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { agreeCamTime, customOrdersProblem, refusesCamTime, customOrdersQueryKey } from './api';

import { DayField, NO_SUCH_DAY } from '@/scheduling/DayField';
import { TimeField, useUnreadableTimes } from '@/scheduling/TimeField';
import { clockOf, dayOf, dayWordOf, minuteOf, zonedInstant } from '@/scheduling/time';

/**
 * « Heure convenue » of a paid cam (Charles 23/12/2026): the owner types the day and the hour agreed with him and with
 * her, where no dispo cam had room, after he missed it, or to move it. In her time, said back in full on the button
 * before it is kept. Her orders, her agenda, her reminder and the chatter's panel then read it as any booked cam; nobody
 * tells the fan, which the form says.
 */
export function CamTime({
  creatorId,
  order,
  zone,
  leading,
}: {
  creatorId: CreatorId;
  order: CustomOrderView;
  zone: string;
  /** Carries the screen's one neon. */
  leading: boolean;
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
      className={`nv-btn nv-btn--sm cso-time__open ${order.cam === null && leading ? 'nv-btn--neon' : 'nv-btn--soft'}`}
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
  const [minute, setMinute] = useState(order.cam === null ? null : minuteOf(order.cam.startsAt, zone));
  const [minutes, setMinutes] = useState('');
  const [dayFault, setDayFault] = useState<'none' | 'unreadable' | 'no_such_day'>('none');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // An hour the server refused stays refused until the day, the hour or the length changes; a failure can be retried.
  const [refused, setRefused] = useState(false);
  const { unreadable, onUnreadable } = useUnreadableTimes();

  const lasts = order.minutes ?? (/^\d{1,3}$/u.test(minutes.trim()) ? Number(minutes) : 0);
  const startsAt = day === '' || minute === null ? null : zonedInstant(day, minute, zone);
  // The hour it already has is nothing to keep again.
  const moved = order.cam === null || startsAt?.getTime() !== Date.parse(order.cam.startsAt);
  const ready =
    startsAt !== null &&
    moved &&
    dayFault === 'none' &&
    !unreadable &&
    lasts >= 1 &&
    lasts <= CUSTOM_MINUTES_MAX;

  const retype = (): void => {
    setProblem(null);
    setRefused(false);
  };

  const save = async (at: Date): Promise<void> => {
    setBusy(true);
    setProblem(null);
    setRefused(false);
    try {
      await agreeCamTime(creatorId, order.id, {
        startsAt: at.toISOString(),
        ...(order.minutes === null && { minutes: lasts }),
      });
      await queryClient.invalidateQueries({ queryKey: customOrdersQueryKey(creatorId) });
      onClose();
    } catch (error) {
      setProblem(customOrdersProblem(error));
      setRefused(refusesCamTime(error));
      setBusy(false);
    }
  };

  return (
    <form
      className="cso-time"
      aria-label={`Heure convenue avec ${order.fanName}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !refused && !busy) void save(startsAt);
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
              retype();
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
              retype();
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
                retype();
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
            : 'L’heure chez elle. Elle la lit dans ses commandes et son agenda, sans notification. Lui n’est pas prévenu : dis-lui l’heure.'}
      </p>
      {problem === null ? null : (
        <p className="ps-error cso-problem" role="alert">
          {problem}
        </p>
      )}
      <div className="cso-time__gestures">
        <button type="submit" className="nv-btn nv-btn--neon nv-btn--sm" disabled={!ready || refused || busy}>
          {ready
            ? `${order.cam === null ? 'Noter' : 'Changer pour'} ${dayWordOf(startsAt.toISOString(), zone, today).toLocaleLowerCase('fr')} à ${clockOf(minuteOf(startsAt, zone))}`
            : order.cam === null
              ? 'Noter l’heure'
              : 'Changer l’heure'}
        </button>
        <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" disabled={busy} onClick={onClose}>
          Fermer
        </button>
      </div>
    </form>
  );
}
