import { COUNTED_SCREENS, SCREEN_USAGE_KEPT_DAYS } from '@impera/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { clearScreenUsage, screenUsageQuery, setScreenUsage } from './api';
import { readUsage, screenName } from './screens';
import './usage.css';

import { Fold } from '@/shell/Fold';
import { Switch } from '@/shell/Switch';
import { SettingLine } from '@/shell/setting/SettingLine';

const dayOf = (day: string): string =>
  new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(day));

const count = (screens: number): string => `${String(screens)} ${screens > 1 ? 'écrans' : 'écran'}`;

/**
 * Réglages › Sécurité, the owner's (ADR 0201): the screens he opens and those he never does, so that he chooses what
 * to hide. Nothing is hidden from here, nor on its own.
 */
export function ScreenUsageLine(): JSX.Element {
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
  const read = data === undefined || data.since === null ? null : { ...readUsage(data), since: data.since };

  return (
    <SettingLine
      name="Tes écrans ouverts"
      tone={usage.isError ? 'warn' : 'quiet'}
      value={
        usage.isError
          ? 'Le compte ne s’affiche pas : le serveur ne répond pas.'
          : data === undefined
            ? undefined
            : read === null
              ? 'Rien de compté'
              : countsText(data.screens.length, read.since, read.daysLeft)
      }
      hint={`Par écran et par jour, rien d’autre : ni l’heure, ni la durée, ni ton appareil. Toi seul les lis, tout s’efface après ${String(SCREEN_USAGE_KEPT_DAYS)} jours.`}
      below={
        <div className="scru-body">
          {data === undefined || read === null ? null : (
            <Fold
              title="Le détail par écran"
              sum={`${count(read.never.length)} jamais ouvert${read.never.length > 1 ? 's' : ''}`}
            >
              <Counts never={read.never} screens={data.screens} />
              {asked ? (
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
            </Fold>
          )}
          {toggle.isError || clear.isError ? (
            <p className="nv-note nv-note--warn" role="alert">
              Rien n’a changé : le serveur ne répond pas. Réessaie dans un instant.
            </p>
          ) : null}
        </div>
      }
    >
      <Switch
        label="Compter les écrans que j’ouvre"
        checked={enabled}
        disabled={data === undefined || toggle.isPending}
        onChange={(next) => {
          toggle.mutate({ enabled: next });
        }}
      />
    </SettingLine>
  );
}

const countsText = (screens: number, since: string, daysLeft: number): string =>
  `${count(screens)} ouvert${screens > 1 ? 's' : ''} sur ${String(COUNTED_SCREENS.length)} depuis le ${dayOf(since)}${
    daysLeft > 0 ? `. Encore ${String(daysLeft)} jour${daysLeft > 1 ? 's' : ''} avant de juger.` : '.'
  }`;

function Counts({
  never,
  screens,
}: Pick<ReturnType<typeof readUsage>, 'never'> & {
  readonly screens: readonly { readonly screen: (typeof COUNTED_SCREENS)[number]; readonly opens: number }[];
}): JSX.Element {
  return (
    <>
      <h3 className="nv-eyebrow">Ouverts</h3>
      <ul className="scru-list">
        {screens.map(({ screen, opens }) => (
          <li key={screen}>
            {screenName(screen)}
            <span className="scru-count">{opens} fois</span>
          </li>
        ))}
      </ul>
      <h3 className="nv-eyebrow">Jamais ouverts</h3>
      <ul className="scru-list">
        {never.map((screen) => (
          <li key={screen}>{screenName(screen)}</li>
        ))}
      </ul>
    </>
  );
}
