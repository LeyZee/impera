import { COUNTED_SCREENS, SCREEN_USAGE_KEPT_DAYS } from '@impera/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { clearScreenUsage, screenUsageQuery, setScreenUsage } from './api';
import { readUsage, screenName } from './screens';
import './usage.css';

import { Switch } from '@/shell/Switch';
import { Panel, PanelSection } from '@/shell/layout';

const dayOf = (day: string): string =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(day));

const count = (screens: number): string => `${String(screens)} ${screens > 1 ? 'écrans' : 'écran'}`;

/**
 * Réglages › Sécurité, the owner's (ADR 0200): the screens he opens and those he never does, so that he chooses what
 * to hide. Nothing is hidden from here, nor on its own.
 */
export function ScreenUsagePanel(): JSX.Element {
  const usage = useQuery({ ...screenUsageQuery, refetchOnMount: 'always' });
  const client = useQueryClient();
  const [asked, setAsked] = useState(false);
  const reread = (): Promise<void> => client.invalidateQueries({ queryKey: screenUsageQuery.queryKey });
  const toggle = useMutation({ mutationFn: setScreenUsage, onSettled: reread });
  const clear = useMutation({
    mutationFn: clearScreenUsage,
    onSuccess: () => {
      setAsked(false);
    },
    onSettled: reread,
  });
  const data = usage.data;
  const enabled = toggle.isPending ? toggle.variables.enabled : (data?.enabled ?? false);
  const failed = usage.isError || toggle.isError || clear.isError;

  return (
    <Panel
      title="Tes écrans ouverts"
      eyebrow="Toi seul"
      actions={
        <label className="scru-switch">
          <span>{enabled ? 'Compté' : 'Arrêté'}</span>
          <Switch
            label="Compter les écrans que j’ouvre"
            checked={enabled}
            disabled={data === undefined || toggle.isPending}
            onChange={(next) => {
              toggle.mutate({ enabled: next });
            }}
          />
        </label>
      }
    >
      <PanelSection>
        <div className="scru-body">
          <p className="scru-text">
            Impera compte tes ouvertures par écran et par jour, rien d’autre : ni l’heure, ni la durée, ni ton
            appareil. Tu es seul à les lire. Tout s’efface après {SCREEN_USAGE_KEPT_DAYS} jours.
          </p>
          {data === undefined || data.since === null ? null : (
            <Counts {...readUsage(data)} since={data.since} screens={data.screens} />
          )}
          {data === undefined || data.since === null ? null : asked ? (
            <div className="scru-ask" role="group" aria-label="Effacer ce qui a été compté">
              <span>Tout effacer et repartir de zéro ?</span>
              <button
                type="button"
                className="nv-btn nv-btn--soft nv-btn--sm"
                disabled={clear.isPending}
                onClick={() => {
                  clear.mutate();
                }}
              >
                Effacer
              </button>
              <button
                type="button"
                className="nv-btn nv-btn--ghost nv-btn--sm"
                onClick={() => {
                  setAsked(false);
                }}
              >
                Annuler
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="nv-btn nv-btn--soft nv-btn--sm scru-clear"
              onClick={() => {
                setAsked(true);
              }}
            >
              Effacer ce qui a été compté
            </button>
          )}
          {failed ? (
            <p className="nv-note nv-note--warn" role="alert">
              {usage.isError
                ? 'Le compte ne s’affiche pas : le serveur ne répond pas.'
                : 'Rien n’a changé : le serveur ne répond pas. Réessaie dans un instant.'}
            </p>
          ) : null}
        </div>
      </PanelSection>
    </Panel>
  );
}

function Counts({
  never,
  daysLeft,
  since,
  screens,
}: ReturnType<typeof readUsage> & {
  readonly since: string;
  readonly screens: readonly { readonly screen: (typeof COUNTED_SCREENS)[number]; readonly opens: number }[];
}): JSX.Element {
  return (
    <>
      <p className="scru-lead">
        {count(screens.length)} ouvert{screens.length > 1 ? 's' : ''} sur {COUNTED_SCREENS.length} depuis le{' '}
        {dayOf(since)}
        {daysLeft > 0 ? `. Encore ${String(daysLeft)} jour${daysLeft > 1 ? 's' : ''} avant de juger.` : '.'}
      </p>
      <details className="nv-disclosure">
        <summary>
          <span className="nv-disclosure__title">Jamais ouverts</span>
          <span className="nv-disclosure__sum">{count(never.length)}</span>
        </summary>
        <div className="nv-disclosure__body">
          <ul className="scru-list">
            {never.map((screen) => (
              <li key={screen}>{screenName(screen)}</li>
            ))}
          </ul>
        </div>
      </details>
      <details className="nv-disclosure">
        <summary>
          <span className="nv-disclosure__title">Ouverts</span>
          <span className="nv-disclosure__sum">{count(screens.length)}</span>
        </summary>
        <div className="nv-disclosure__body">
          <ul className="scru-list">
            {screens.map(({ screen, opens }) => (
              <li key={screen}>
                {screenName(screen)}
                <span className="scru-count">{opens} fois</span>
              </li>
            ))}
          </ul>
        </div>
      </details>
    </>
  );
}
