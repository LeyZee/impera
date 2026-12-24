import {
  NOTIFICATION_KINDS,
  NotificationKindsSchema,
  NotificationPreferencesSchema,
  type NotificationKind,
  type NotificationKinds,
  type NotificationPreferences,
} from '@impera/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState, type JSX } from 'react';

import { NotificationInbox } from './NotificationInbox';
import {
  PUSH_KEY_URL,
  pushState,
  readServerKey,
  turnOffPush,
  turnOnPush,
  type PushState,
  type TurnOnOutcome,
} from './push';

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

const PREFERENCES_URL = '/v1/notifications/preferences';
const preferencesQuery = {
  queryKey: ['notifications', 'preferences'],
  queryFn: async (): Promise<NotificationPreferences> => {
    const response = await fetch(PREFERENCES_URL, { credentials: 'include' });
    if (!response.ok) throw new Error(`preferences_${String(response.status)}`);
    return NotificationPreferencesSchema.parse(await response.json());
  },
} as const;

const KINDS_URL = '/v1/notifications/kinds';
const kindsQuery = {
  queryKey: ['notifications', 'kinds'],
  queryFn: async (): Promise<NotificationKinds> => {
    const response = await fetch(KINDS_URL, { credentials: 'include' });
    if (!response.ok) throw new Error(`kinds_${String(response.status)}`);
    return NotificationKindsSchema.parse(await response.json());
  },
} as const;

/** Her sorts (ADR 0150 § 16 ter), one line each with what it brings. */
interface KindWords {
  readonly title: string;
  readonly hint: string;
  /** The confirmation once saved, agreed with its title. */
  readonly on: string;
  readonly off: string;
}
const KIND_WORDS: Readonly<Record<NotificationKind, KindWords>> = {
  agency_request: {
    // One switch for all the server rings under this kind: a content asked, a moment proposed, the reminder before a
    // task (creator-notices.ts, remind.ts). The label and its sentence say the same (recette L04-16).
    title: 'Demandes et rappels',
    hint: 'Quand l’agence te demande un contenu ou te propose un moment, et un rappel avant une tâche de ton agenda.',
    on: 'Demandes et rappels : activés.',
    off: 'Demandes et rappels : coupés.',
  },
  week_to_validate: {
    title: 'Ta semaine à valider',
    hint: 'Quand ta semaine est prête, à relire et valider.',
    on: 'Ta semaine à valider : activée.',
    off: 'Ta semaine à valider : coupée.',
  },
  earnings: {
    title: 'Tes gains',
    hint: 'Ta part, à chaque vente.',
    on: 'Tes gains : activés.',
    off: 'Tes gains : coupés.',
  },
  lives: {
    title: 'Tes lives',
    hint: 'Avant un live prévu.',
    on: 'Tes lives : activés.',
    off: 'Tes lives : coupés.',
  },
};

const DEFAULT_QUIET = { startMinute: 22 * 60, endMinute: 8 * 60 } as const;
const QUIET_OFF = { startMinute: 0, endMinute: 0 } as const;
const EMPTY_RANGE = 'Une plage doit commencer et finir à des heures différentes.';

const STATE_WORDS: Readonly<Record<PushState, string>> = {
  on: 'Cet appareil reçoit les notifications d’Impera.',
  off: 'Les notifications sont coupées sur cet appareil.',
  denied:
    'Les notifications d’Impera sont refusées sur cet appareil. Pour les rouvrir : réglages du téléphone ou du navigateur, puis Impera, puis Notifications.',
  needs_install: 'Sur iPhone, les notifications n’arrivent que dans Impera installée sur l’écran d’accueil.',
  unsupported: 'Ce navigateur ne reçoit pas de notifications.',
};

const FAILURE_WORDS: Readonly<Record<Exclude<TurnOnOutcome, 'on'>, string>> = {
  denied: 'Refusé : rien ne sonnera sur cet appareil.',
  failed: 'L’activation n’a pas abouti. Réessaie dans un instant.',
  needs_install: STATE_WORDS.needs_install,
  unsupported: STATE_WORDS.unsupported,
};

function ThisDevice({
  quiet = false,
  saving,
}: {
  quiet?: boolean;
  /** « Enregistrer » is on the page: it is the one thing to do, and this gesture steps back. */
  saving: boolean;
}): JSX.Element {
  const main = saving ? 'nv-btn--soft' : 'nv-btn--neon';
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Read before the touch on « Activer », so that the question leaves at once (iOS, see push.ts).
  const serverKey = useQuery({
    queryKey: [PUSH_KEY_URL],
    queryFn: readServerKey,
    enabled: state === 'off',
    staleTime: Infinity,
  });
  const key = serverKey.data;

  useEffect(() => {
    let live = true;
    void pushState().then((read) => {
      if (live) setState(read);
    });
    return () => {
      live = false;
    };
  }, []);

  const act = async (work: () => Promise<string | null>): Promise<void> => {
    setBusy(true);
    setNote(null);
    try {
      setNote(await work());
      setState(await pushState());
    } finally {
      setBusy(false);
    }
  };

  const test = async (): Promise<string> => {
    const response = await fetch('/v1/notifications/test', { method: 'POST', credentials: 'include' });
    if (response.status === 404) return 'Aucun appareil abonné sur ce compte : active d’abord.';
    return response.ok ? 'Envoyée : elle arrive dans quelques secondes.' : 'L’envoi n’a pas abouti.';
  };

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
        state === 'off' && serverKey.isError && !quiet ? (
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
          disabled={busy || key === undefined}
          onClick={() => {
            if (key === undefined) return;
            void act(async () => {
              const outcome = await turnOnPush(key);
              return outcome === 'on' ? null : FAILURE_WORDS[outcome];
            });
          }}
        >
          Activer les notifications
        </button>
      ) : null}
      {state === 'on' ? (
        <>
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            disabled={busy}
            onClick={() => {
              void act(test);
            }}
          >
            Envoyer un test
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm"
            disabled={busy}
            onClick={() => {
              void act(async () => {
                await turnOffPush();
                return null;
              });
            }}
          >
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

/** What quiet hours and the daily cap leave out, in the words of the reader: the creator has no shift (CREA-12). */
const QUIET_WORDS = {
  team: 'Rien ne sonne. Un récapitulatif t’attend à la fin. Le début de ton propre shift sonne quand même.',
  creator: 'Rien ne sonne. Un récapitulatif t’attend à la fin.',
} as const;
const CAP_WORDS = {
  team: 'Rappels, routine, équipe. Les ventes et le début de ton shift ne comptent pas.',
  creator: 'Rappels et routine. Tes ventes ne comptent pas.',
} as const;

function QuietHours({
  saved,
  creator,
  onChanged,
}: {
  saved: NotificationPreferences;
  creator: boolean;
  /** Whether something waits for « Enregistrer ». */
  onChanged: (changed: boolean) => void;
}): JSX.Element {
  const words = creator ? 'creator' : 'team';
  const client = useQueryClient();
  const [draft, setDraft] = useState(saved);
  // Its own switch (recette 05/11, PRO-01): start equal to end while an hour is typed is a range to correct, never
  // quiet hours switched off under the user's fingers. Off is written as start = end only when it is saved.
  const [quietOn, setQuietOn] = useState(saved.quietHours.startMinute !== saved.quietHours.endMinute);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const { unreadable, onUnreadable } = useUnreadableTimes();
  const emptyRange = quietOn && draft.quietHours.startMinute === draft.quietHours.endMinute;
  const toSave: NotificationPreferences = quietOn ? draft : { ...draft, quietHours: QUIET_OFF };
  const changed = JSON.stringify(toSave) !== JSON.stringify(saved);
  useEffect(() => {
    onChanged(changed);
  }, [changed, onChanged]);

  const save = async (): Promise<void> => {
    setBusy(true);
    setNote(null);
    try {
      const response = await fetch(PREFERENCES_URL, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(NotificationPreferencesSchema.parse(toSave)),
      });
      if (!response.ok) {
        setNote('Pas enregistré. Réessaie dans un instant.');
        return;
      }
      client.setQueryData(
        preferencesQuery.queryKey,
        NotificationPreferencesSchema.parse(await response.json()),
      );
      setNote('Enregistré.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SettingLine
        name="Heures calmes"
        value={quietOn ? QUIET_WORDS[words] : 'Sans heures calmes, tout sonne à toute heure.'}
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
      <SettingLine name="Au plus par jour" value={CAP_WORDS[words]}>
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
              disabled={unreadable || emptyRange || busy}
              onClick={() => {
                void save();
              }}
            >
              Enregistrer
            </button>
          ) : null}
        </li>
      )}
    </>
  );
}

/**
 * What she receives, sort by sort (ADR 0150 § 16 ter): each switch saves at once; a refused save puts it back and says
 * so. The agency never sees these choices.
 */
function Kinds(): JSX.Element {
  const client = useQueryClient();
  const kinds = useQuery(kindsQuery);
  const [note, setNote] = useState<{
    readonly kind: NotificationKind;
    readonly text: string;
    readonly failed: boolean;
  } | null>(null);

  const toggle = async (kind: NotificationKind, on: boolean): Promise<void> => {
    const before = kinds.data;
    if (before === undefined) return;
    const next = { ...before, [kind]: on };
    client.setQueryData(kindsQuery.queryKey, next);
    setNote(null);
    try {
      const response = await fetch(KINDS_URL, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(NotificationKindsSchema.parse(next)),
      });
      if (!response.ok) throw new Error(`kinds_${String(response.status)}`);
      client.setQueryData(kindsQuery.queryKey, NotificationKindsSchema.parse(await response.json()));
      setNote({ kind, text: on ? KIND_WORDS[kind].on : KIND_WORDS[kind].off, failed: false });
    } catch {
      client.setQueryData(kindsQuery.queryKey, before);
      setNote({ kind, text: 'Pas enregistré. Réessaie dans un instant.', failed: true });
    }
  };

  const data = kinds.data;
  if (data === undefined)
    return (
      <SettingLine
        name="Ce que tu reçois"
        value={undefined}
        failed={kinds.isError}
        onRetry={() => {
          void kinds.refetch();
        }}
      />
    );
  return (
    <>
      {NOTIFICATION_KINDS.map((kind) => (
        <SettingLine
          key={kind}
          name={KIND_WORDS[kind].title}
          value={KIND_WORDS[kind].hint}
          below={
            note?.kind === kind ? (
              <p
                className={note.failed ? 'nv-notif__error' : 'nv-notif__note'}
                role={note.failed ? 'alert' : 'status'}
              >
                {note.text}
              </p>
            ) : null
          }
        >
          <Switch
            checked={data[kind]}
            label={KIND_WORDS[kind].title}
            onChange={(on) => {
              void toggle(kind, on);
            }}
          />
        </SettingLine>
      ))}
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
  const preferences = useQuery(preferencesQuery);
  const [saving, setSaving] = useState(false);
  return (
    <Page>
      <PageHeader eyebrow={<OffRailBack />} title="Notifications" />
      <div className="nv-notif">
        <NotificationInbox />
        <SettingCard
          title="Ce qui sonne"
          lead={creator ? 'Toi seule vois ces choix ; l’agence ne les voit pas.' : undefined}
        >
          <ThisDevice quiet={preferences.isError && preferences.data === undefined} saving={saving} />
          {creator ? <Kinds /> : null}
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
            <QuietHours saved={preferences.data} creator={creator} onChanged={setSaving} />
          )}
          {owner ? <MorningBriefSettings /> : null}
        </SettingCard>
      </div>
    </Page>
  );
}
