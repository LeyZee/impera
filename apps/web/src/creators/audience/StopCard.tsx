import { AGENT_AUDIENCE_STOP_AFTER_MAX, type CreatorId } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type JSX } from 'react';

import { Stepper } from '../shoot/Stepper';

import { SwitchHere } from './SwitchHere';
import { audienceKey, saveStopAfter } from './api';

import type { AgentState } from '@/agent/state';
import { SettingCard, SettingLine } from '@/shell/setting/SettingLine';

/** « Quand elle s'arrête »: how many fans who feel someone else writes, the same day, cut her for all of them. */
export function StopCard({
  creatorId,
  creatorName,
  stopAfter,
  agent,
}: {
  creatorId: CreatorId;
  creatorName: string;
  stopAfter: number | null;
  agent: AgentState | null;
}): JSX.Element {
  const client = useQueryClient();
  const [value, setValue] = useState(stopAfter);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ readonly text: string; readonly bad: boolean } | null>(null);

  const save = async (): Promise<void> => {
    setSaving(true);
    const outcome = await saveStopAfter(creatorId, value);
    setSaving(false);
    if (outcome.kind === 'ok') client.setQueryData(audienceKey(creatorId), outcome.view);
    setNotice(
      outcome.kind === 'ok'
        ? { text: 'Enregistré.', bad: false }
        : { text: 'Pas enregistré : réessaie dans un instant.', bad: true },
    );
  };

  return (
    <SettingCard title="Quand elle s’arrête">
      <SettingLine
        name="Arrêt pour tous les fans"
        value={
          value === null
            ? 'Jamais d’elle-même'
            : `${String(value)} fan${value > 1 ? 's' : ''} dans la journée`
        }
        hint={
          value === null
            ? 'Utilise + pour fixer combien de fans doivent dire « c’est plus toi » le même jour.'
            : 'Lyah s’arrête pour tous dès que ce seuil de « c’est plus toi » est atteint.'
        }
        below={
          <div className="au-stop">
            {notice === null ? null : (
              <p
                className="au-notice"
                data-bad={notice.bad || undefined}
                role={notice.bad ? 'alert' : 'status'}
              >
                {notice.text}
              </p>
            )}
            <button
              type="button"
              className="nv-btn nv-btn--soft"
              data-idle={value === stopAfter ? true : undefined}
              disabled={value === stopAfter || saving}
              aria-busy={saving}
              onClick={() => void save()}
            >
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            {agent?.kind === 'off' ? null : (
              <SwitchHere creatorId={creatorId} creatorName={creatorName} agent={agent} />
            )}
          </div>
        }
      >
        <Stepper
          label="Fans avant de tout couper"
          value={value}
          min={1}
          max={AGENT_AUDIENCE_STOP_AFTER_MAX}
          disabled={saving}
          onEmpty={() => {
            setValue(null);
            setNotice(null);
          }}
          onChange={(next) => {
            setValue(next);
            setNotice(null);
          }}
        />
      </SettingLine>
    </SettingCard>
  );
}
