import type { NotificationPreferences } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState, type JSX } from 'react';

import { HerNotifications } from './HerNotifications';
import { NotificationInbox } from './NotificationInbox';
import { preferencesQuery, useSavePreferences } from './preferences-api';
import { STATE_WORDS, useThisDevice } from './this-device';

import { Stepper } from '@/creators/shoot/Stepper';
import { MorningBriefSettings } from '@/morning-brief/MorningBriefSettings';
import { TimeField, useUnreadableTimes } from '@/scheduling/TimeField';
import { OffRailBack } from '@/shell/OffRailBack';
import { Switch } from '@/shell/Switch';
import { Page, PageHeader } from '@/shell/layout';
import { SettingCard, SettingLine } from '@/shell/setting/SettingLine';

/**
 * /notifications (CR-01): for every role, from the account's menu. First « Tes notifications », the last seven days,
 * where the morning recap leads (trou 9 du 21/11). Then this device: on or off, and a test. The account: quiet hours
 * and the daily cap, which the server applies to every device (ADR 0042 § 7).
 */

const DEFAULT_QUIET = { startMinute: 22 * 60, endMinute: 8 * 60 } as const;
const QUIET_OFF = { startMinute: 0, endMinute: 0 } as const;
const EMPTY_RANGE = 'Une plage doit commencer et finir à des heures différentes.';

function ThisDevice({
  quiet = false,
  saving,
}: {
  quiet?: boolean;
  /** « Enregistrer » is on the page: it is the one thing to do, and this gesture steps back. */
  saving: boolean;
}): JSX.Element {
  const main = saving ? 'nv-btn--soft' : 'nv-btn--neon';
  const { state, busy, note, ready, keyFailed, turnOn, turnOff, test } = useThisDevice();

  return (
    <SettingLine
      name="Cet appareil"
      value={state === null ? undefined : STATE_WORDS[state]}
      tone={state === 'denied' ? 'warn' : 'quiet'}
      below={
        note !== null ? (
          <p className="nv-notif__note" role="status">
            {note}
          </p>
        ) : // The page says the server is silent once, under this line: it keeps quiet then (ETA-05).
        state === 'off' && keyFailed && !quiet ? (
          <p className="nv-notif__note" role="status">
            Impera ne répond pas pour l’instant : rouvre cette page dans un instant pour activer.
          </p>
        ) : null
      }
    >
      {state === 'off' ? (
        <button
          type="button"
          className={`nv-btn ${main} nv-btn--sm`}
          disabled={busy || !ready}
          onClick={turnOn}
        >
          Activer les notifications
        </button>
      ) : null}
      {state === 'on' ? (
        <>
          <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" disabled={busy} onClick={test}>
            Envoyer un test
          </button>
          <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" disabled={busy} onClick={turnOff}>
            Couper sur cet appareil
          </button>
        </>
      ) : null}
      {state === 'needs_install' ? (
        <Link to="/aide/installer" className={`nv-btn ${main} nv-btn--sm`}>
          Installer Impera
        </Link>
      ) : null}
    </SettingLine>
  );
}

/** What quiet hours and the daily cap leave out. */
const QUIET_WORDS =
  'Rien ne sonne. Un récapitulatif t’attend à la fin. Le début de ton propre shift sonne quand même.';
const CAP_WORDS = 'Rappels, routine, équipe. Les ventes et le début de ton shift ne comptent pas.';

function QuietHours({
  saved,
  onChanged,
}: {
  saved: NotificationPreferences;
  /** Whether something waits for « Enregistrer ». */
  onChanged: (changed: boolean) => void;
}): JSX.Element {
  const saving = useSavePreferences();
  const [draft, setDraft] = useState(saved);
  // Its own switch (recette 05/11, PRO-01): start equal to end while an hour is typed is a range to correct, never
  // quiet hours switched off under the user's fingers. Off is written as start = end only when it is saved.
  const [quietOn, setQuietOn] = useState(saved.quietHours.startMinute !== saved.quietHours.endMinute);
  const [note, setNote] = useState<string | null>(null);
  const { unreadable, onUnreadable } = useUnreadableTimes();
  const emptyRange = quietOn && draft.quietHours.startMinute === draft.quietHours.endMinute;
  const toSave: NotificationPreferences = quietOn ? draft : { ...draft, quietHours: QUIET_OFF };
  const changed = JSON.stringify(toSave) !== JSON.stringify(saved);
  useEffect(() => {
    onChanged(changed);
  }, [changed, onChanged]);

  const save = (): void => {
    setNote(null);
    saving.mutate(toSave, {
      onSuccess: () => {
        setNote('Enregistré.');
      },
      onError: (error) => {
        setNote(error.message);
      },
    });
  };

  return (
    <>
      <SettingLine
        name="Heures calmes"
        value={quietOn ? QUIET_WORDS : 'Sans heures calmes, tout sonne à toute heure.'}
        below={
          quietOn ? (
            <div className="nv-notif__hours">
              <span className="nv-notif__hint">De</span>
              <TimeField
                value={draft.quietHours.startMinute}
                label="Début des heures calmes"
                spoken
                onChange={(startMinute) => {
                  setDraft({ ...draft, quietHours: { ...draft.quietHours, startMinute } });
                }}
                onUnreadable={onUnreadable}
              />
              {/* « De 22 h à 8 h » holds on one line of a phone; « le lendemain » goes under it. */}
              <span className="nv-notif__hint">à</span>
              <TimeField
                value={draft.quietHours.endMinute}
                label="Fin des heures calmes"
                spoken
                onChange={(endMinute) => {
                  setDraft({ ...draft, quietHours: { ...draft.quietHours, endMinute } });
                }}
                onUnreadable={onUnreadable}
              />
              {draft.quietHours.endMinute < draft.quietHours.startMinute ? (
                <span className="nv-notif__hint">le lendemain</span>
              ) : null}
              {unreadable ? (
                // An hour that does not read says how to write one, never only a grey « Enregistrer » (recette MOD-07).
                <p className="nv-notif__error" role="alert">
                  Écris une heure, comme 23 h ou 23:30.
                </p>
              ) : emptyRange ? (
                <p className="nv-notif__error" role="alert">
                  {EMPTY_RANGE}
                </p>
              ) : null}
            </div>
          ) : null
        }
      >
        <Switch
          checked={quietOn}
          label={`Heures calmes : ${quietOn ? 'actives' : 'coupées'}`}
          onChange={(on) => {
            setQuietOn(on);
            // Back on after a save that switched them off: the usual night, rather than an empty range.
            if (on && draft.quietHours.startMinute === draft.quietHours.endMinute) {
              setDraft({ ...draft, quietHours: DEFAULT_QUIET });
            }
          }}
        />
      </SettingLine>
      <SettingLine name="Au plus par jour" value={CAP_WORDS}>
        <Stepper
          label="Notifications au plus par jour"
          value={draft.dailyCap}
          min={1}
          max={30}
          onChange={(dailyCap) => {
            setDraft({ ...draft, dailyCap });
          }}
        />
      </SettingLine>
      {/* Only once something changed: a dead button says nothing. */}
      {!changed && note === null ? null : (
        <li className="nv-notif__save">
          <span className="nv-notif__hint" role="status">
            {note ?? 'Pas encore enregistré'}
          </span>
          {changed ? (
            <button
              type="button"
              className="nv-btn nv-btn--neon nv-btn--sm"
              disabled={unreadable || emptyRange || saving.isPending}
              onClick={save}
            >
              Enregistrer
            </button>
          ) : null}
        </li>
      )}
    </>
  );
}

export function NotificationsPage({
  creator = false,
  owner = false,
}: {
  creator?: boolean;
  /** His own morning brief is set here (ADR 0202). */
  owner?: boolean;
}): JSX.Element {
  return (
    <Page>
      <PageHeader eyebrow={<OffRailBack />} title="Notifications" />
      {creator ? <HerNotifications /> : <TeamNotifications owner={owner} />}
    </Page>
  );
}

function TeamNotifications({ owner }: { owner: boolean }): JSX.Element {
  const preferences = useQuery(preferencesQuery);
  const [saving, setSaving] = useState(false);
  return (
    <div className="nv-notif">
      <NotificationInbox />
      <SettingCard title="Ce qui sonne">
        <ThisDevice quiet={preferences.isError && preferences.data === undefined} saving={saving} />
        {preferences.data === undefined ? (
          <SettingLine
            name="Heures calmes"
            value={undefined}
            failed={preferences.isError}
            onRetry={() => {
              void preferences.refetch();
            }}
          />
        ) : (
          <QuietHours saved={preferences.data} onChanged={setSaving} />
        )}
        {owner ? <MorningBriefSettings /> : null}
      </SettingCard>
    </div>
  );
}
