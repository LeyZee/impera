import { MORNING_BRIEF_DAYS_BEFORE, type MorningBriefSettings as Settings } from '@impera/contracts';
import type { JSX } from 'react';

import { useBriefSettings, useSaveBriefSettings } from './api';
import './morning-brief.css';

import { Stepper } from '@/creators/shoot/Stepper';
import { hourLabel } from '@/screens/dashboard/agency/view';
import { Select } from '@/shell/Select';
import { Switch } from '@/shell/Switch';
import { Panel, PanelSection } from '@/shell/layout';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

const HOURS = Array.from({ length: 24 }, (_, hour) => ({ value: String(hour), label: hourLabel(hour) }));

/**
 * « Ton point du matin » on Notifications, the owner's (ADR 0202): one switch for the notification and the card, its
 * hour, and from how many days of sale a creator without one is flagged. Each choice saves at once.
 */
export function MorningBriefSettings(): JSX.Element {
  const settings = useBriefSettings();
  const save = useSaveBriefSettings();
  if (settings.data === undefined)
    return settings.isError ? (
      <Failure
        onRetry={() => {
          void settings.refetch();
        }}
      />
    ) : (
      <Skeleton label="Chargement de ton point du matin…">
        <SkeletonCard lines={2} />
      </Skeleton>
    );
  const data = settings.data;
  const change = (next: Partial<Settings>): void => {
    save.mutate({ ...data, ...next });
  };
  return (
    <Panel className="mbr-set">
      <PanelSection>
        <label className="nv-notif__row">
          <span className="nv-notif__label">
            <strong>Ton point du matin</strong>
            <span className="nv-notif__hint">
              La notification et la carte du Dashboard. Éteint, tu ne reçois ni l’une ni l’autre.
            </span>
          </span>
          <Switch
            checked={data.enabled}
            label="Ton point du matin"
            onChange={(enabled) => {
              change({ enabled });
            }}
          />
        </label>
      </PanelSection>
      {data.enabled ? (
        <PanelSection>
          <div className="nv-notif__row">
            <span className="mbr-set__label">Heure</span>
            <Select
              className="mbr-set__hour"
              ariaLabel="Heure de ton point du matin"
              value={String(data.hour)}
              options={HOURS}
              search="never"
              onChange={(hour) => {
                change({ hour: Number(hour) });
              }}
            />
          </div>
        </PanelSection>
      ) : null}
      {data.enabled ? (
        <PanelSection>
          <div className="nv-notif__row mbr-set__silent">
            <span className="nv-notif__label">
              <span className="mbr-set__label">Signaler une créatrice sans vente</span>
              <span className="nv-notif__hint">
                si elle a vendu au moins ce nombre de jours sur les {MORNING_BRIEF_DAYS_BEFORE} d’avant. Vide,
                personne n’est signalé.
              </span>
            </span>
            <Stepper
              label="Jours avec une vente"
              value={data.silentFromDays}
              min={1}
              max={MORNING_BRIEF_DAYS_BEFORE}
              empty="vide"
              onEmpty={() => {
                change({ silentFromDays: null });
              }}
              onChange={(silentFromDays) => {
                change({ silentFromDays });
              }}
            />
          </div>
        </PanelSection>
      ) : null}
      {save.error === null ? null : (
        <PanelSection>
          <p className="nv-notif__error" role="alert">
            {save.error.message}
          </p>
        </PanelSection>
      )}
    </Panel>
  );
}
