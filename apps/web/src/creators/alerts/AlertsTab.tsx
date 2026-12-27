import {
  CREATOR_ALERT_MODES,
  CREATOR_ALERT_ROLES,
  type CreatorAlertLine,
  type CreatorAlertMode,
  type CreatorAlertRole,
  type CreatorAlertsView,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type JSX, type KeyboardEvent as ReactKeyboardEvent } from 'react';

import { ALERTS_ERRORS, alertsErrorKind, alertsQueryKey, saveCreatorAlert, useCreatorAlerts } from './api';
import {
  ALERT_TEXT,
  FAMILY_TITLES,
  SESSION_RELAYED,
  MODE_LABELS,
  MODE_SENTENCES,
  ROLE_LABELS,
  byFamily,
  reachWords,
  reachesNobody,
  withMode,
} from './model';

import { useCreatorsOverview } from '@/creators/overview/api';
import { Fold } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';
import { Failure } from '@/shell/states';

import './alerts.css';

/** What the last change said, on the line it was made on. */
interface LineStatus {
  readonly code: CreatorAlertLine['code'];
  readonly text: string;
  readonly failed: boolean;
}

/**
 * Créatrices › Alertes (ADR 0150), the owner's alone: for each alert of hers, by role, whether it rings (Reçoit),
 * comes without sound (Sourdine) or reaches nobody (Rien). The safety relays always ring, night included: no control,
 * the words. Each line says who it reaches and opens on its choices. A change is saved at once, line by line; she never sees this tab (her own Notifications are hers).
 */
export function AlertsTab({
  creatorId,
  creatorName,
}: {
  creatorId: string;
  creatorName: string;
}): JSX.Element {
  const read = useCreatorAlerts(creatorId);
  const client = useQueryClient();
  const relayed =
    useCreatorsOverview().data?.find((card) => card.creatorId === creatorId)?.keyAnswers === true;
  const [status, setStatus] = useState<LineStatus | null>(null);
  const view = read.data;

  if (view === undefined) {
    return read.isError ? (
      <Failure onRetry={() => void read.refetch()} />
    ) : (
      <div className="ca-page" aria-busy="true" aria-label="Lecture de ses alertes">
        <div className="nv-plate ps-panel ca-skeleton" />
        <div className="nv-plate ps-panel ca-skeleton ca-skeleton--tall" />
      </div>
    );
  }

  async function change(
    line: CreatorAlertLine,
    role: CreatorAlertRole,
    mode: CreatorAlertMode,
  ): Promise<void> {
    const routes = withMode(line.routes, role, mode);
    const key = alertsQueryKey(creatorId);
    const put = (next: CreatorAlertLine): void => {
      client.setQueryData<CreatorAlertsView>(key, (old) =>
        old === undefined
          ? old
          : { ...old, alerts: old.alerts.map((each) => (each.code === next.code ? next : each)) },
      );
    };
    // A read under way would bring the old line back over this one (CODE-04).
    await client.cancelQueries({ queryKey: key });
    // Shown at once; the server's answer, or what it holds, comes after.
    put({ ...line, routes, isDefault: false });
    setStatus(null);
    try {
      put(await saveCreatorAlert(creatorId, line.code, routes));
      setStatus({ code: line.code, text: `${ALERT_TEXT[line.code].title} : enregistré.`, failed: false });
    } catch (error) {
      // Read again rather than the line as it was: a change made since and saved is never undone (CODE-04).
      void client.invalidateQueries({ queryKey: key });
      setStatus({ code: line.code, text: ALERTS_ERRORS[alertsErrorKind(error)], failed: true });
    }
  }

  return (
    <div className="ca-page">
      <section className="nv-plate ps-panel ca-head" aria-labelledby="ca-title">
        <h2 className="nv-h2 ca-head__title" id="ca-title">
          Ses alertes
        </h2>
        <p className="ps-lead ca-head__lead">
          Qui est prévenu quand il se passe quelque chose chez {creatorName}. Elle ne voit pas cet onglet.
        </p>
      </section>
      {byFamily(view.alerts).map((group) => (
        <section
          key={group.family}
          className="nv-plate ps-panel ca-card"
          aria-labelledby={`ca-family-${group.family}`}
        >
          <header className="ca-card__head">
            <h3 className="nv-h3 ca-card__title" id={`ca-family-${group.family}`}>
              {FAMILY_TITLES[group.family]}
            </h3>
          </header>
          <ul className="ca-lines">
            {group.lines.map((line) => (
              <AlertRow
                key={line.code}
                line={line}
                relayed={relayed}
                status={status?.code === line.code ? status : null}
                onChange={(role, mode) => {
                  void change(line, role, mode);
                }}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function AlertRow({
  line,
  relayed,
  status,
  onChange,
}: {
  line: CreatorAlertLine;
  /** Her session expired and the sending key takes over (ADR 0213 § 27). */
  relayed: boolean;
  status: LineStatus | null;
  onChange: (role: CreatorAlertRole, mode: CreatorAlertMode) => void;
}): JSX.Element {
  const text = ALERT_TEXT[line.code];
  const sentence = line.code === 'session_expired' && relayed ? SESSION_RELAYED : text.sentence;
  const nobody = !line.locked && reachesNobody(line.routes);
  return (
    <li>
      <Fold
        title={text.title}
        long
        sum={nobody ? <span className="ca-nobody">Personne ne reçoit cette alerte.</span> : reachWords(line)}
      >
        <div className="ca-line">
          <p className="ca-line__sentence">{sentence}</p>
          {line.locked ? (
            <p className="ca-line__always">
              <LockIcon />
              Part toujours, à tout le monde, même la nuit.
            </p>
          ) : (
            <div className="ca-line__roles">
              {CREATOR_ALERT_ROLES.map((role) => (
                <div key={role} className="ca-role">
                  <span className="ca-role__name">{ROLE_LABELS[role]}</span>
                  {line.chattersClosed && role === 'chatter_on_shift' ? (
                    // Never to a chatter (ADR 0094 § 3): an alert of the agency, shut for them by the code.
                    <p className="ca-role__closed">
                      <LockIcon />
                      Jamais, c’est une alerte de pilotage
                    </p>
                  ) : (
                    <ModeChoice
                      label={`${text.title}, ${ROLE_LABELS[role]}`}
                      value={line.routes[role]}
                      onChange={(mode) => {
                        onChange(role, mode);
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
          <p
            className="ca-status"
            role={status?.failed === true ? 'alert' : 'status'}
            data-failed={status?.failed === true ? 'true' : undefined}
          >
            {status?.text ?? ''}
          </p>
        </div>
      </Fold>
    </li>
  );
}

/** Arrow keys of the radio group and the way they move (as the appearance choice). */
const STEPS: Readonly<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Reçoit · Sourdine · Rien for one role: the design system's segmented control. */
function ModeChoice({
  label,
  value,
  onChange,
}: {
  label: string;
  value: CreatorAlertMode;
  onChange: (mode: CreatorAlertMode) => void;
}): JSX.Element {
  const group = useRef<HTMLDivElement>(null);
  const index = CREATOR_ALERT_MODES.indexOf(value);
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const count = CREATOR_ALERT_MODES.length;
    const next = CREATOR_ALERT_MODES[(index + step + count) % count];
    if (next === undefined) return;
    group.current?.querySelector<HTMLButtonElement>(`[data-value="${next}"]`)?.focus();
    onChange(next);
  };
  return (
    <div
      ref={group}
      className="nv-seg ca-seg"
      role="radiogroup"
      aria-label={label}
      style={{ '--nv-seg-count': CREATOR_ALERT_MODES.length, '--nv-seg-index': index }}
      onKeyDown={onKeyDown}
    >
      <span className="nv-seg__thumb" aria-hidden="true" />
      {CREATOR_ALERT_MODES.map((mode) => (
        <button
          key={mode}
          type="button"
          role="radio"
          className="nv-seg__opt ca-seg__opt"
          data-value={mode}
          data-tip={`${MODE_LABELS[mode]} : ${MODE_SENTENCES[mode]}`}
          aria-checked={mode === value}
          tabIndex={mode === value ? 0 : -1}
          onClick={() => {
            if (mode !== value) onChange(mode);
          }}
        >
          {MODE_LABELS[mode]}
        </button>
      ))}
    </div>
  );
}

function LockIcon(): JSX.Element {
  return <Icon name="locked" />;
}
