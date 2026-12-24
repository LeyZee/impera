import { MORNING_BRIEF_DAYS_BEFORE, type MorningBriefSettings as Settings } from '@impera/contracts';
import type { JSX } from 'react';

import { useBriefSettings, useSaveBriefSettings } from './api';
import './morning-brief.css';

import { Stepper } from '@/creators/shoot/Stepper';
import { hourLabel } from '@/screens/dashboard/agency/view';
import { Select } from '@/shell/Select';
import { Switch } from '@/shell/Switch';
import { SettingLine } from '@/shell/setting/SettingLine';

const HOURS = Array.from({ length: 24 }, (_, hour) => ({ value: String(hour), label: hourLabel(hour) }));

/**
 * « Ton point du matin » on Notifications, the owner's (ADR 0202): one switch for the notification and the card, its
 * hour, and from how many days of sale a creator without one is flagged. Each choice saves at once.
 */
export function MorningBriefSettings(): JSX.Element {
  const settings = useBriefSettings();
  const save = useSaveBriefSettings();
  if (settings.data === undefined)
    return (
      <SettingLine
        name="Ton point du matin"
        value={undefined}
        failed={settings.isError}
        onRetry={() => {
          void settings.refetch();
        }}
      />
    );
  const data = settings.data;
  const change = (next: Partial<Settings>): void => {
    save.mutate({ ...data, ...next });
  };
  return (
    <>
      <SettingLine
        name="Ton point du matin"
        value="La notification et la carte du Dashboard"
        below={
          save.error === null ? null : (
            <p className="nv-notif__error" role="alert">
              {save.error.message}
            </p>
          )
        }
      >
        <Switch
          checked={data.enabled}
          label="Ton point du matin"
          onChange={(enabled) => {
            change({ enabled });
          }}
        />
      </SettingLine>
      {data.enabled ? (
        <SettingLine name="Son heure" value="À ton heure">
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
        </SettingLine>
      ) : null}
      {data.enabled ? (
        <SettingLine
          name="Signaler une créatrice sans vente"
          value={`Si elle a vendu au moins ce nombre de jours sur les ${String(MORNING_BRIEF_DAYS_BEFORE)} d’avant. Vide, personne n’est signalé.`}
        >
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
        </SettingLine>
      ) : null}
    </>
  );
}
