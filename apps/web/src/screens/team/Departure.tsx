import { DEPARTURE_MAX_DAYS_AHEAD, DEPARTURE_REASON_MAX, type MemberDeparture } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useId, useState, type JSX } from 'react';

import { cancelDeparture, DEPARTURES_KEY, useDepartures } from './api';
import { ERROR_MESSAGES } from './model';

import { Segment } from '@/creators/persona/fields';
import { DayField } from '@/scheduling/DayField';
import { TimeField, useUnreadableTimes } from '@/scheduling/TimeField';
import { addDays, clockAt, dayOf, longDay, readerZone, zonedInstant } from '@/scheduling/time';
import { MEMBER_LEAD, useConfirmAgain } from '@/settings/services/ConfirmAgain';

/** When a member leaves, as the form holds it: `endsAt` null for now, `undefined` while the day or hour is missing. */
export interface DepartureWhen {
  readonly later: boolean;
  readonly endsAt: string | null | undefined;
  readonly reason: string | null;
}

export const LEAVES_NOW: DepartureWhen = { later: false, endsAt: null, reason: null };

const WHENS = [
  { value: 'now', label: 'Maintenant' },
  { value: 'later', label: 'Plus tard' },
] as const;

/** « Parti »: now, or at a day and an hour within a month (ADR 0166 § 1), with a note the member never reads. */
export function DepartureFields({
  when,
  onChange,
}: {
  when: DepartureWhen;
  onChange: (when: DepartureWhen) => void;
}): JSX.Element {
  const id = useId();
  const zone = readerZone();
  const today = dayOf(new Date(), zone);
  const [day, setDay] = useState('');
  const [minute, setMinute] = useState<number | null>(null);
  const [badDay, setBadDay] = useState(false);
  const { none, onUnreadable } = useReadable();
  const at = (d: string, m: number | null): string | undefined =>
    d === '' || m === null ? undefined : zonedInstant(d, m, zone).toISOString();
  const refused = refusalOf(day, minute, today, zone);
  const tell = (d: string, m: number | null): void => {
    onChange({ ...when, later: true, endsAt: refusalOf(d, m, today, zone) === null ? at(d, m) : undefined });
  };

  return (
    <div className="tm-leave">
      <Segment
        label="Quand part ce membre"
        options={WHENS}
        value={when.later ? 'later' : 'now'}
        onChange={(value) => {
          if (value === 'now') onChange({ ...when, later: false, endsAt: null });
          else tell(day, minute);
        }}
      />
      {when.later ? (
        <div className="tm-leave__at nv-swap">
          <div className="nv-field">
            <label className="nv-field__label" htmlFor={`${id}-day`}>
              Son dernier jour
            </label>
            <DayField
              id={`${id}-day`}
              value={day}
              optional
              onChange={(next) => {
                setDay(next);
                tell(next, minute);
              }}
              onUnreadable={setBadDay}
            />
          </div>
          <div className="nv-field">
            <span className="nv-field__label" aria-hidden="true">
              Heure
            </span>
            <TimeField
              label="Heure du départ"
              value={minute}
              onChange={(next) => {
                setMinute(next);
                tell(day, next);
              }}
              onUnreadable={onUnreadable}
            />
          </div>
          {badDay || !none ? (
            <p className="tm-hint tm-hint--error">Un jour comme 31/12, une heure comme 18 h.</p>
          ) : refused === null ? null : (
            <p className="tm-hint tm-hint--error" role="alert">
              {refused}
            </p>
          )}
        </div>
      ) : null}
      <label className="nv-field">
        <span className="nv-field__label">Pourquoi (facultatif, jamais montré au membre)</span>
        <input
          className="nv-field__control nv-glass"
          maxLength={DEPARTURE_REASON_MAX}
          autoComplete="off"
          value={when.reason ?? ''}
          onChange={(event) => {
            const said = event.target.value;
            onChange({ ...when, reason: said.trim() === '' ? null : said });
          }}
        />
      </label>
    </div>
  );
}

/** Whether every hour typed reads as one. */
function useReadable(): { none: boolean; onUnreadable: (field: string, unreadable: boolean) => void } {
  const { unreadable, onUnreadable } = useUnreadableTimes();
  const report = useCallback(
    (field: string, bad: boolean) => {
      onUnreadable(field, bad);
    },
    [onUnreadable],
  );
  return { none: !unreadable, onUnreadable: report };
}

/** Why this hour cannot be a departure's; `null` when it can, or while one of the two is missing. */
function refusalOf(day: string, minute: number | null, today: string, zone: string): string | null {
  if (day === '' || minute === null) return null;
  if (zonedInstant(day, minute, zone).getTime() <= Date.now()) return 'Cette heure est déjà passée.';
  return day > addDays(today, DEPARTURE_MAX_DAYS_AHEAD)
    ? `Au plus ${String(DEPARTURE_MAX_DAYS_AHEAD)} jours à l’avance.`
    : null;
}

/** « Part le mercredi 31 décembre à 18 h », on the member's page until it applies, and the way back. */
export function PlannedDeparture({ memberId, name }: { memberId: string; name: string }): JSX.Element | null {
  const departures = useDepartures(true);
  const planned = departures.data?.find((one) => one.memberId === memberId && one.state === 'scheduled');
  return planned === undefined ? null : <Planned departure={planned} name={name} />;
}

function Planned({ departure, name }: { departure: MemberDeparture; name: string }): JSX.Element {
  const client = useQueryClient();
  const confirm = useConfirmAgain();
  const zone = readerZone();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const cancel = async (): Promise<void> => {
    setBusy(true);
    setProblem(null);
    const outcome = await cancelDeparture(departure.id);
    if (outcome.kind === 'ok') await client.invalidateQueries({ queryKey: DEPARTURES_KEY });
    setBusy(false);
    if (outcome.kind === 'reauth')
      confirm.ask(() => {
        void cancel();
      });
    if (outcome.kind === 'refused') setProblem(ERROR_MESSAGES[outcome.code]);
    if (outcome.kind === 'failed')
      setProblem('Rien n’a changé : le serveur ne répond pas. Réessaie dans un instant.');
  };
  const prompt = confirm.prompt({ lead: MEMBER_LEAD, layout: 'inline', onBusyChange: setBusy });
  return (
    <section
      className={departure.late ? 'nv-note nv-note--warn tm-reveal-gone' : 'nv-note tm-reveal-gone'}
      aria-label="Départ prévu"
    >
      <p className="nv-note__title">
        Part le {longDay(dayOf(departure.endsAt, zone))} à {clockAt(departure.endsAt, zone)}
      </p>
      <span>
        {departure.late
          ? `L’heure est passée et ${name} a encore accès à Impera. Annule, puis choisis « Parti » maintenant.`
          : `D’ici là ${name} garde son accès. Ensuite Impera le ferme et prépare son relevé final.`}
      </span>
      {prompt ?? (
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm tm-reveal-gone__tick tm-leave__undo"
          disabled={busy}
          aria-busy={busy}
          onClick={() => {
            void cancel();
          }}
        >
          Annuler le départ
        </button>
      )}
      {problem === null ? null : (
        <p className="tm-warn" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
}
