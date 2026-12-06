import { VIEW_AS_DEFAULT_MINUTES } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState, type JSX, type KeyboardEvent as ReactKeyboardEvent } from 'react';

import { saveViewAsSettings, useViewAsSettings, VIEW_AS_SETTINGS_KEY } from './api';
import './view-as.css';

import { PasswordPrompt } from '@/settings/services/PasswordPrompt';
import { Panel, PanelSection } from '@/shell/layout';

/** The lengths offered, within the bounds the server keeps (5 to 60 minutes). */
const CHOICES = [5, 15, 30, 60] as const;
const STEPS: Readonly<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
const label = (minutes: number): string => (minutes === 60 ? '1 h' : `${String(minutes)} min`);

/**
 * Réglages › Sécurité, the owner's (EQ-19): how long a view of a member's screen lasts before it closes on its own.
 * Changing it asks for the password and the code when they were not given lately.
 */
export function ViewDurationPanel(): JSX.Element {
  const settings = useViewAsSettings();
  const client = useQueryClient();
  const group = useRef<HTMLDivElement>(null);
  const labelId = useId();
  const [asked, setAsked] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const minutes = settings.data?.minutes ?? VIEW_AS_DEFAULT_MINUTES;
  const at = Math.max(
    0,
    CHOICES.findIndex((choice) => choice === minutes),
  );

  const pick = async (value: number): Promise<void> => {
    if (value === minutes) return;
    setFailed(false);
    const outcome = await saveViewAsSettings(value);
    if (outcome.kind === 'ok') {
      setAsked(null);
      client.setQueryData(VIEW_AS_SETTINGS_KEY, outcome.value);
    } else if (outcome.kind === 'reauth') setAsked(value);
    else setFailed(true);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = CHOICES[(at + step + CHOICES.length) % CHOICES.length];
    if (next === undefined) return;
    group.current?.querySelector<HTMLButtonElement>(`[data-value="${String(next)}"]`)?.focus();
    void pick(next);
  };

  return (
    <Panel title="Voir l’écran d’un membre" eyebrow="Voir comme">
      <PanelSection>
        <div className="va-duration">
          <p className="va-hint" id={labelId}>
            Depuis la fiche d’un membre, tu ouvres Impera comme il le voit, en lecture seule ; un manager
            actif le peut pour un chatteur. La vue se ferme seule au bout de ce temps.
          </p>
          {asked === null ? (
            <div
              ref={group}
              className="nv-seg nv-glass nv-glass--thin va-duration__seg"
              role="radiogroup"
              aria-labelledby={labelId}
              aria-disabled={settings.isPending}
              style={{ '--nv-seg-count': CHOICES.length, '--nv-seg-index': at }}
              onKeyDown={onKeyDown}
            >
              <span className="nv-seg__thumb nv-glass nv-glass--thin" aria-hidden="true" />
              {CHOICES.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  className="nv-seg__opt"
                  data-value={value}
                  aria-checked={value === minutes}
                  tabIndex={value === minutes ? 0 : -1}
                  disabled={settings.isPending}
                  onClick={() => {
                    void pick(value);
                  }}
                >
                  {label(value)}
                </button>
              ))}
            </div>
          ) : (
            <PasswordPrompt
              lead={`Pour passer la durée d’une vue à ${label(asked)}, confirme ton mot de passe et ton code.`}
              onConfirmed={() => {
                void pick(asked);
              }}
              onCancel={() => {
                setAsked(null);
              }}
            />
          )}
          {failed || settings.isError ? (
            <p className="va-hint va-hint--warn" role="alert">
              {failed
                ? 'La durée n’a pas changé : le serveur ne répond pas. Réessaie dans un instant.'
                : 'La durée ne s’affiche pas : le serveur ne répond pas.'}
            </p>
          ) : null}
        </div>
      </PanelSection>
    </Panel>
  );
}
