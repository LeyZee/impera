import {
  BIG_SALE_MAX_MINOR,
  type NotificationChoices,
  type NotificationChoicesRead,
  type NotificationPreferences,
  type SaleRing,
} from '@impera/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useState, type JSX } from 'react';

import { NotificationInbox } from './NotificationInbox';
import { inboxQuery, markInboxSeen } from './inbox';
import {
  choicesQuery,
  kindsQuery,
  preferencesQuery,
  useSaveChoices,
  useSaveKinds,
  useSavePreferences,
  usePause,
} from './preferences-api';
import type { PushState } from './push';
import { useThisDevice, type ThisDevice } from './this-device';
import './her-notifications.css';

import { readHersAgain, saveMoments, useHerQuestions } from '@/ask-her/api';
import { failureWords, momentsWords } from '@/ask-her/words';
import { useMorningSettings, useSaveMorningSettings } from '@/her-morning/api';
import { cn } from '@/lib/utils';
import { amountInput, parseAmount } from '@/reports/model';
import { ViewChoice } from '@/scheduling/ViewChoice';
import { addDays, clockAt, clockOf, dayOf, lengthOf, longDay, readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { hourLabel } from '@/screens/dashboard/agency/view';
import { Icon } from '@/shell/Icon';
import { Select } from '@/shell/Select';
import { Switch } from '@/shell/Switch';
import { SettingCard, SettingLine } from '@/shell/setting/SettingLine';
import { markNotificationsSeen } from '@/shell/unseen-notifications';

/**
 * A creator's Notifications (maquette validée par Charles le 24/12): first her device, only when it receives nothing;
 * then what came, or what rings. Each choice saves at once, and the agency sees none of them.
 */
type View = 'received' | 'rings';

/** Turned on without hours to give back, her moment is at the end of the afternoon. */
const FIRST_MOMENTS: readonly number[] = [18 * 60];

interface KeptMoments {
  readonly kept: readonly number[];
  readonly onKeep: (moments: readonly number[]) => void;
}

const VIEWS = [
  { id: 'received', label: 'Reçues' },
  { id: 'rings', label: 'Ce qui sonne' },
] as const satisfies readonly { readonly id: View; readonly label: string }[];

export function HerNotifications(): JSX.Element {
  const [view, setView] = useState<View>('received');
  const device = useThisDevice();
  // The hours she turned off here, given back if she changes her mind before leaving the page.
  const [kept, setKept] = useState<readonly number[]>(FIRST_MOMENTS);
  // Opened, her list is read: the number on the app's icon goes, on every device at its next notification.
  useEffect(() => {
    void markInboxSeen();
  }, []);
  // On her phone the menu lights Moi, never its bell, which marks them seen on a computer: her page does it itself.
  const { data } = useQuery(inboxQuery);
  useEffect(() => {
    markNotificationsSeen();
  }, [data]);
  return (
    <div className="hnt">
      <Silent device={device} />
      <div className="hnt__views">
        <ViewChoice label="Notifications" options={VIEWS} value={view} onChange={setView} />
      </div>
      {view === 'received' ? (
        <NotificationInbox hers />
      ) : (
        <div className="hnt__rings">
          <div className="hnt__side">
            <Pause />
            <Sales />
          </div>
          <div className="hnt__side hnt__side--end">
            <Moments kept={kept} onKeep={setKept} />
            <AtOnce />
          </div>
          <Discretion device={device} />
        </div>
      )}
    </div>
  );
}

const SILENT_WORDS: Readonly<Record<Exclude<PushState, 'on'>, { title: string; text: string }>> = {
  off: {
    title: 'Active tes notifications',
    text: 'Ton téléphone te demandera si Impera peut t’en envoyer. Réponds « Autoriser ».',
  },
  needs_install: {
    title: 'Ajoute Impera à ton écran d’accueil',
    text: 'Sur iPhone, les notifications n’arrivent qu’après. Ouvre Impera depuis sa nouvelle icône, puis active-les.',
  },
  denied: {
    title: 'Cet appareil bloque Impera',
    text: 'Ouvre ses réglages, puis Notifications, puis Impera. Autorise, et reviens ici.',
  },
  unsupported: {
    title: 'Ce navigateur ne reçoit pas de notifications',
    text: 'Ouvre Impera sur ton téléphone pour les recevoir.',
  },
};

/** The device that receives nothing says so before anything else: no setting below would ring. */
function Silent({ device }: { device: ThisDevice }): JSX.Element | null {
  const { state, note } = device;
  if (state === null || state === 'on') return null;
  const words = SILENT_WORDS[state];
  const said =
    note ??
    (state === 'off' && device.keyFailed
      ? 'Impera ne répond pas pour l’instant : rouvre cette page dans un instant pour activer.'
      : null);
  return (
    <section className="nv-plate nv-plate--pad hnt-silent" aria-label={words.title}>
      <div className="hnt-silent__words">
        <h2 className="nv-h3">{words.title}</h2>
        <p>{words.text}</p>
        {said === null ? null : (
          <p className="nv-notif__note" role="status">
            {said}
          </p>
        )}
      </div>
      {state === 'off' ? (
        <button
          type="button"
          className="nv-btn nv-btn--neon"
          disabled={device.busy || !device.ready}
          onClick={device.turnOn}
        >
          Activer
        </button>
      ) : state === 'needs_install' ? (
        <Link to="/aide/installer" className="nv-btn nv-btn--neon">
          Voir comment faire
        </Link>
      ) : state === 'denied' ? (
        <button type="button" className="nv-btn nv-btn--soft" disabled={device.busy} onClick={device.check}>
          C’est fait, vérifier
        </button>
      ) : null}
    </section>
  );
}

const Refused = ({ error }: { error: Error | null }): JSX.Element | null =>
  error === null ? null : (
    <p className="nv-notif__error" role="alert">
      {error.message}
    </p>
  );

const HOUR_MS = 3_600_000;

/** « 19 h 42 », « demain, 9 h », and any later day by its name, in her own time. */
function untilText(until: Date, now: Date): string {
  const zone = readerZone();
  const [day, today] = [dayOf(until, zone), dayOf(now, zone)];
  const hour = clockAt(until, zone);
  if (day === today) return hour;
  return `${day === addDays(today, 1) ? 'demain' : longDay(day).toLowerCase()},\u00a0${hour}`;
}

/** « Faire une pause »: an hour, or until her next morning. Her appointments still ring (politique, PASSES_A_PAUSE). */
function Pause(): JSX.Element {
  const now = useNow();
  const choices = useQuery(choicesQuery);
  const next = useMorningSettings().data?.nextAt;
  const pause = usePause();
  const until = choices.data?.pausedUntil ?? null;
  const end = until === null || Date.parse(until) <= now.getTime() ? null : new Date(until);
  const start = (at: Date): void => {
    pause.mutate(at);
  };
  return (
    <section
      className="nv-plate nv-plate--pad hnt-pause"
      aria-label={end === null ? 'Faire une pause' : 'En pause'}
    >
      {end === null ? (
        <>
          <h2 className="nv-h3">Faire une pause</h2>
          <p className="hnt__lead">Seuls tes rendez-vous sonneront encore.</p>
          <div className="hnt-pause__choices">
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              disabled={choices.data === undefined || pause.isPending}
              onClick={() => {
                start(new Date(Date.now() + HOUR_MS));
              }}
            >
              1 heure
            </button>
            {next === undefined ? null : (
              <button
                type="button"
                className="nv-btn nv-btn--soft"
                disabled={choices.data === undefined || pause.isPending}
                onClick={() => {
                  start(new Date(next));
                }}
              >
                Jusqu’à {untilText(new Date(next), now)}
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="hnt-pause__on">
          <div>
            <h2 className="nv-h3">En pause jusqu’à {untilText(end, now)}</h2>
            <p className="hnt__lead">Seuls tes rendez-vous sonnent encore.</p>
          </div>
          <button
            type="button"
            className="nv-btn nv-btn--soft"
            disabled={pause.isPending}
            onClick={() => {
              pause.mutate(null);
            }}
          >
            Reprendre
          </button>
        </div>
      )}
      <Refused error={pause.error} />
    </section>
  );
}

const SALE_WORDS: readonly { readonly ring: SaleRing; readonly name: string; readonly hint: string }[] = [
  { ring: 'all', name: 'Toutes', hint: 'Chacune sonne, sauf quand elles s’enchaînent' },
  {
    ring: 'first',
    name: 'La première du jour',
    hint: 'Les autres mettent à jour un seul bandeau, sans bruit',
  },
  { ring: 'none', name: 'Aucune', hint: 'Tu les retrouves dans Gains' },
];

/** Which of her sales ring, and from what amount one rings again after the first. */
function Sales(): JSX.Element {
  const choices = useQuery(choicesQuery);
  const save = useSaveChoices();
  const data = choices.data;
  if (data === undefined)
    return (
      <SettingCard title="Tes ventes">
        <Reading name="Ce qui sonne" query={choices} />
      </SettingCard>
    );
  const change = (next: Partial<NotificationChoices>): void => {
    save.mutate({ ...choicesOf(data), ...next });
  };
  return (
    <SettingCard title="Tes ventes">
      <li>
        <div className="hnt-choice" role="radiogroup" aria-label="Quelles ventes sonnent">
          {SALE_WORDS.map(({ ring, name, hint }) => (
            <button
              key={ring}
              type="button"
              role="radio"
              className="hnt-choice__line"
              aria-checked={data.sales === ring}
              onClick={() => {
                if (data.sales !== ring) change({ sales: ring });
              }}
            >
              <i className="hnt-choice__ring" aria-hidden="true" />
              <span>
                <strong>{name}</strong>
                <small>{hint}</small>
              </span>
            </button>
          ))}
        </div>
        <Refused error={save.error} />
      </li>
      {data.sales === 'first' ? (
        <BigSale
          minor={data.bigSaleMinor}
          onChange={(bigSaleMinor) => {
            change({ bigSaleMinor });
          }}
        />
      ) : null}
    </SettingCard>
  );
}

/** What she set, without the pause, which is its own gesture. */
const choicesOf = ({
  sales,
  bigSaleMinor,
  discreet,
  camReminderMinutes,
}: NotificationChoicesRead): NotificationChoices => ({ sales, bigSaleMinor, discreet, camReminderMinutes });

/** « Une grosse vente, dès »: her part, typed; empty, only the first of the day rings. Saved on leaving the field. */
function BigSale({
  minor,
  onChange,
}: {
  minor: number | null;
  onChange: (minor: number | null) => void;
}): JSX.Element {
  const shown = minor === null ? '' : amountInput(minor);
  const [text, setText] = useState(shown);
  const [wrong, setWrong] = useState(false);
  const leave = (): void => {
    const typed = text.trim() === '' ? null : parseAmount(text, false, BIG_SALE_MAX_MINOR);
    const bad = text.trim() !== '' && (typed === null || typed === 0);
    setWrong(bad);
    if (!bad && typed !== minor) onChange(typed);
  };
  return (
    <SettingLine
      name="Une grosse vente, dès"
      value="Ta part. Vide, seule la première sonne."
      below={
        wrong ? (
          <p className="nv-notif__error" role="alert">
            Écris un montant, comme 40 ou 40,50.
          </p>
        ) : null
      }
    >
      <span className="hnt-amount">
        <input
          className="nv-field__control nv-num"
          inputMode="decimal"
          aria-label="Une grosse vente, dès, en euros"
          aria-invalid={wrong}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setWrong(false);
          }}
          onBlur={leave}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
        <span aria-hidden="true">€</span>
      </span>
    </SettingLine>
  );
}

const HOURS = Array.from({ length: 24 }, (_, hour) => ({ value: String(hour), label: hourLabel(hour) }));

/** « Ton matin » and « Ton moment »: the two hours her phone rings for all that can wait. */
function Moments(props: KeptMoments): JSX.Element {
  const several = (useHerQuestions().data?.moments.length ?? 0) > 1;
  return (
    <SettingCard title={several ? 'Tes moments' : 'Tes deux moments'}>
      <Morning />
      <HerMoment {...props} />
    </SettingCard>
  );
}

const IN_HER_DAY = 'Éteint, tu retrouves tout dans Aujourd’hui';

/** Her hour, and whether it rings; the card stays in Aujourd'hui either way. */
function Morning(): JSX.Element {
  const settings = useMorningSettings();
  const save = useSaveMorningSettings();
  const data = settings.data;
  if (data === undefined) return <Reading name="Ton matin" query={settings} />;
  return (
    <SettingLine
      name="Ton matin"
      value={data.enabled ? 'Hier, en un coup d’œil' : IN_HER_DAY}
      below={<Refused error={save.error} />}
    >
      <div className="hnt__both">
        <Select
          className="hnt__hour"
          ariaLabel="Heure de ton matin"
          value={String(data.hour)}
          options={HOURS}
          search="never"
          onChange={(hour) => {
            save.mutate({ enabled: data.enabled, hour: Number(hour) });
          }}
        />
        <Switch
          checked={data.enabled}
          label="Ton matin"
          onChange={(enabled) => {
            save.mutate({ enabled, hour: data.hour });
          }}
        />
      </div>
    </SettingLine>
  );
}

/** The same hours as « Tes moments » of her team's questions: one setting, which she may cut in several there. */
function HerMoment({ kept, onKeep }: KeptMoments): JSX.Element {
  const client = useQueryClient();
  const hers = useHerQuestions();
  const save = useMutation({
    mutationFn: async (moments: readonly number[]) => {
      const outcome = await saveMoments(moments);
      if (outcome.kind !== 'ok') throw new Error(failureWords(outcome));
      await readHersAgain(client);
    },
  });
  const moments = hers.data?.moments;
  if (moments === undefined) return <Reading name="Ton moment" query={hers} />;
  const [first] = moments;
  return (
    <SettingLine
      name="Ton moment"
      value={
        first === undefined
          ? IN_HER_DAY
          : moments.length > 1
            ? 'Tout ce qu’on te demande, à ces heures-là'
            : 'Tout ce qu’on te demande, en une fois'
      }
      below={<Refused error={save.error} />}
    >
      <div className="hnt__both">
        {first === undefined ? null : moments.length > 1 ? (
          <Link to="/aujourdhui/ce-que-ton-equipe-sait" className="hnt__hours nv-num">
            {momentsWords(moments)}
            <Icon name="next" />
          </Link>
        ) : (
          <Select
            className={cn('hnt__hour', first % 60 !== 0 && 'hnt__hour--long')}
            ariaLabel="Heure de ton moment"
            value={String(first)}
            options={hoursFor(first)}
            search="never"
            onChange={(minute) => {
              save.mutate([Number(minute)]);
            }}
          />
        )}
        <Switch
          checked={first !== undefined}
          label="Ton moment"
          onChange={(on) => {
            if (!on) onKeep(moments);
            save.mutate(on ? kept : []);
          }}
        />
      </div>
    </SettingLine>
  );
}

const REMINDERS = [15, 30, 60, 120] as const;
/** The choice that leaves it to her team. */
const BY_TEAM = 'team';

/** « Ce qui ne peut pas attendre » (creator-notices.ts, remind.ts): one switch, and how long before an appointment. */
function AtOnce(): JSX.Element {
  const kinds = useQuery(kindsQuery);
  const choices = useQuery(choicesQuery);
  const saveKinds = useSaveKinds();
  const saveChoices = useSaveChoices();
  const [on, chosen] = [kinds.data?.agency_request, choices.data];
  return (
    <SettingCard title="Ce qui ne peut pas attendre">
      {kinds.data === undefined || on === undefined ? (
        <Reading name="Tout de suite" query={kinds} />
      ) : (
        <SettingLine
          name="Tout de suite"
          value={
            on
              ? 'Commandes, rendez-vous, tâches, et contenus à rendre le jour même'
              : 'Éteint, tu les retrouves dans Aujourd’hui'
          }
          below={<Refused error={saveKinds.error} />}
        >
          <Switch
            checked={on}
            label="Tout de suite"
            onChange={(next) => {
              saveKinds.mutate({ ...kinds.data, agency_request: next });
            }}
          />
        </SettingLine>
      )}
      {on === false ? null : chosen === undefined ? (
        <Reading name="Ton rappel avant un rendez-vous" query={choices} />
      ) : (
        <SettingLine
          name="Ton rappel avant un rendez-vous"
          value={
            chosen.camReminderMinutes === null
              ? 'Réglé par ton équipe'
              : 'Le temps de te préparer, même la nuit'
          }
          below={<Refused error={saveChoices.error} />}
        >
          <Select
            className="hnt__hour hnt__hour--long"
            ariaLabel="Combien de temps avant un rendez-vous"
            value={chosen.camReminderMinutes === null ? BY_TEAM : String(chosen.camReminderMinutes)}
            options={[
              { value: BY_TEAM, label: 'Auto' },
              ...REMINDERS.map((minutes) => ({
                value: String(minutes),
                label: lengthOf(minutes * 60_000),
              })),
            ]}
            search="never"
            onChange={(value) => {
              saveChoices.mutate({
                ...choicesOf(chosen),
                camReminderMinutes: value === BY_TEAM ? null : Number(value),
              });
            }}
          />
        </SettingLine>
      )}
    </SettingCard>
  );
}

/** What a locked screen says, when nothing rings, and this device. */
function Discretion({ device }: { device: ThisDevice }): JSX.Element {
  const choices = useQuery(choicesQuery);
  const preferences = useQuery(preferencesQuery);
  const save = useSaveChoices();
  const data = choices.data;
  return (
    <SettingCard title="Discrétion">
      {data === undefined ? (
        <Reading name="Notifications discrètes" query={choices} />
      ) : (
        <SettingLine
          name="Notifications discrètes"
          value="Ni montant ni vente sur l’écran verrouillé"
          below={<Refused error={save.error} />}
        >
          <Switch
            checked={data.discreet}
            label="Notifications discrètes"
            onChange={(discreet) => {
              save.mutate({ ...choicesOf(data), discreet });
            }}
          />
        </SettingLine>
      )}
      {preferences.data === undefined ? (
        <Reading name="Silence" query={preferences} />
      ) : (
        <Silence saved={preferences.data} />
      )}
      {device.state === 'on' ? (
        <SettingLine
          name="Cet appareil"
          value="Il reçoit les notifications"
          below={
            device.note === null ? null : (
              <p className="nv-notif__note" role="status">
                {device.note}
              </p>
            )
          }
        >
          <div className="hnt__both" data-under="">
            <button
              type="button"
              className="nv-btn nv-btn--soft nv-btn--sm"
              disabled={device.busy}
              onClick={device.test}
            >
              Tester
            </button>
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm"
              disabled={device.busy}
              onClick={device.turnOff}
            >
              Couper
            </button>
          </div>
        </SettingLine>
      ) : null}
    </SettingCard>
  );
}

const NIGHT = { startMinute: 22 * 60, endMinute: 8 * 60 } as const;
const OFF = { startMinute: 0, endMinute: 0 } as const;

/** Every hour, and hers when she had typed another one before; never the hour at the other end, a silence of nothing. */
const hoursFor = (minute: number, other?: number): { readonly value: string; readonly label: string }[] =>
  [...new Set([...Array.from({ length: 24 }, (_, hour) => hour * 60), minute])]
    .filter((one) => one !== other)
    .sort((one, next) => one - next)
    .map((one) => ({ value: String(one), label: clockOf(one) }));

/** Her quiet hours: a switch, then from when to when, saved at each choice. */
function Silence({ saved }: { saved: NotificationPreferences }): JSX.Element {
  const save = useSavePreferences();
  const { startMinute, endMinute } = saved.quietHours;
  const on = startMinute !== endMinute;
  const write = (quietHours: NotificationPreferences['quietHours']): void => {
    save.mutate({ ...saved, quietHours });
  };
  return (
    <SettingLine
      name="Silence"
      value={
        on
          ? 'Seuls tes moments, tes rendez-vous et ce qui est pour le soir même sonnent'
          : 'Tout sonne à toute heure'
      }
      below={
        on || save.error !== null ? (
          <>
            {on ? (
              <div className="nv-notif__hours">
                <span className="nv-notif__hint">De</span>
                <Select
                  className="hnt__hour"
                  ariaLabel="Début du silence"
                  value={String(startMinute)}
                  options={hoursFor(startMinute, endMinute)}
                  search="never"
                  onChange={(minute) => {
                    write({ startMinute: Number(minute), endMinute });
                  }}
                />
                <span className="nv-notif__hint">à</span>
                <Select
                  className="hnt__hour"
                  ariaLabel="Fin du silence"
                  value={String(endMinute)}
                  options={hoursFor(endMinute, startMinute)}
                  search="never"
                  onChange={(minute) => {
                    write({ startMinute, endMinute: Number(minute) });
                  }}
                />
              </div>
            ) : null}
            <Refused error={save.error} />
          </>
        ) : null
      }
    >
      <Switch
        checked={on}
        label="Silence"
        onChange={(next) => {
          write(next ? NIGHT : OFF);
        }}
      />
    </SettingLine>
  );
}

/** A line still read, or that could not be. */
function Reading({
  name,
  query,
}: {
  name: string;
  query: { readonly isError: boolean; readonly refetch: () => unknown };
}): JSX.Element {
  return (
    <SettingLine
      name={name}
      value={undefined}
      failed={query.isError}
      onRetry={() => {
        void query.refetch();
      }}
    />
  );
}
