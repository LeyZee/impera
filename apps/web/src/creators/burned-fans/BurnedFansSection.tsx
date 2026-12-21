import type { CreatorId } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import '../fan-tiers/fan-tiers.css';
import { Field } from '../persona/fields';

import { burnSettingKey, saveBurnSetting, useBurnSetting } from './api';
import { BURN_FIELDS, burnSettingOf, burnTextsOf, type BurnTexts } from './model';

import { Failure, SkeletonCard } from '@/shell/states';

/**
 * Créatrices › Compte › Fans brûlés (ADR 0186), the owner's alone: the four numbers of the rule he validated on
 * 27/11. Empty, nothing is counted and the Dashboard says to set them here.
 */
export function BurnedFansSection({ creatorId }: { creatorId: CreatorId }): JSX.Element {
  const read = useBurnSetting(creatorId);
  if (read.data === undefined)
    return read.isError ? <Failure onRetry={() => void read.refetch()} /> : <SkeletonCard />;
  return <BurnForm key={creatorId} creatorId={creatorId} initial={burnTextsOf(read.data.setting)} />;
}

function BurnForm({ creatorId, initial }: { creatorId: CreatorId; initial: BurnTexts }): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const [texts, setTexts] = useState(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const read = burnSettingOf(texts);
  const dirty = BURN_FIELDS.some(([key]) => texts[key] !== initial[key]);

  async function save(): Promise<void> {
    if (!('setting' in read)) return;
    setSaving(true);
    const ok = await saveBurnSetting(creatorId, read.setting);
    setSaving(false);
    setNotice(ok ? 'Règle enregistrée.' : 'Pas enregistré : réessaie dans un instant.');
    if (ok) {
      await client.invalidateQueries({ queryKey: burnSettingKey(creatorId) });
      await client.invalidateQueries({ queryKey: ['dashboard', 'agency', 'burned'] });
    }
  }

  return (
    <section className="nv-plate ft-card" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="nv-h2 ft-title">
        Fans brûlés
      </h2>
      <p className="ft-lead">
        Un fan acquis (il a acheté, ou il a vraiment discuté) que l’on perd : il se plaint, demande un
        remboursement, ou se tait malgré nos messages. La même règle pour l’IA et pour l’équipe, jamais une
        sanction. Tant que les cases sont vides, rien n’est compté.
      </p>
      <form
        className="ft-fields"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        {BURN_FIELDS.map(([key, label, unit]) => (
          <Field key={key} label={label} id={`${id}-${key}`}>
            <div className="ft-amount">
              <input
                id={`${id}-${key}`}
                className="nv-glass nv-field__control ps-input"
                inputMode="numeric"
                autoComplete="off"
                value={texts[key]}
                disabled={saving}
                onChange={(event) => {
                  setTexts({ ...texts, [key]: event.target.value });
                  setNotice(null);
                }}
              />
              <span className="ft-unit" aria-hidden="true">
                {unit}
              </span>
            </div>
          </Field>
        ))}
        {'problem' in read && dirty ? (
          <p className="ft-problem" role="alert">
            {read.problem}
          </p>
        ) : null}
        <div className="ft-actions">
          <button
            type="submit"
            className="nv-btn nv-btn--neon"
            disabled={!dirty || saving || !('setting' in read)}
          >
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
          {notice === null ? null : (
            <span className="ft-notice" role="status">
              {notice}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
