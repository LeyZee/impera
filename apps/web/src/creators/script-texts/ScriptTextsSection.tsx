import type { CreatorId, ScriptTextsBody } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { Field, Segment } from '../persona/fields';

import { saveScriptTexts, scriptTextsKey, useScriptTexts } from './api';
import { bodyOf, DELAY_FIELDS, DELAY_UNIT_OPTIONS, formOf, sameForms } from './model';
import '../fan-tiers/fan-tiers.css';
import '../meeting-tiers/meeting-tiers.css';
import './script-texts.css';

/**
 * Créatrices › Compte › Textes des scripts (ADR 0112 § 4, § 9 bis), the owner's alone: whether Lyah plays the texts
 * the agency writes around a step's media in the script editor (teaser, rhythm, messages after the media), and after
 * how long each message after the media leaves. Off and unset by default; an empty delay never sends its message. No
 * value is suggested: he types them.
 */
export function ScriptTextsSection({ creatorId }: { creatorId: CreatorId }): JSX.Element | null {
  const read = useScriptTexts(creatorId);
  if (read.data === undefined) return null;
  return <ScriptTextsFormView key={creatorId} creatorId={creatorId} stored={read.data} />;
}

function ScriptTextsFormView({
  creatorId,
  stored,
}: {
  creatorId: CreatorId;
  stored: ScriptTextsBody;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const initial = formOf(stored);
  const [form, setForm] = useState(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const read = bodyOf(form);
  const dirty = !sameForms(form, initial);

  async function save(): Promise<void> {
    if (!('body' in read)) return;
    setSaving(true);
    const ok = await saveScriptTexts(creatorId, read.body);
    setSaving(false);
    setNotice(ok ? 'Textes des scripts enregistrés.' : 'Pas enregistré : réessaie dans un instant.');
    if (!ok) return;
    setForm(formOf(read.body));
    await client.invalidateQueries({ queryKey: scriptTextsKey(creatorId) });
  }

  return (
    <section className="nv-plate ft-card" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="nv-h2 ft-title">
        Textes des scripts
      </h2>
      <p className="ft-lead">
        Lyah joue les textes écrits dans l’éditeur de scripts : le teaser avant le média, le rythme de chaque
        étape, puis les messages après le média. Elle les adapte à ce que le fan vient de dire, sans rien
        promettre de plus que le média. Une seule relance par étape payante. Un délai laissé vide : ce message
        ne part pas.
      </p>
      <form
        className="ft-fields mt-fields"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <label className="st-switch" htmlFor={`${id}-enabled`}>
          <span>Lyah joue les textes de l’agence</span>
          <input
            id={`${id}-enabled`}
            type="checkbox"
            role="switch"
            className="nv-switch"
            checked={form.enabled}
            disabled={saving}
            onChange={(event) => {
              setForm({ ...form, enabled: event.target.checked });
              setNotice(null);
            }}
          />
        </label>
        {DELAY_FIELDS.map(([key, label]) => (
          <Field key={key} label={label} id={`${id}-${key}`}>
            <div className="mt-duration">
              <input
                id={`${id}-${key}`}
                className="nv-glass nv-field__control ps-input mt-amount"
                inputMode="numeric"
                autoComplete="off"
                value={form.delays[key].amount}
                disabled={saving}
                onChange={(event) => {
                  setForm({
                    ...form,
                    delays: { ...form.delays, [key]: { ...form.delays[key], amount: event.target.value } },
                  });
                  setNotice(null);
                }}
              />
              <Segment
                label={`Unité : ${label}`}
                options={DELAY_UNIT_OPTIONS}
                value={form.delays[key].unit}
                onChange={(unit) => {
                  setForm({ ...form, delays: { ...form.delays, [key]: { ...form.delays[key], unit } } });
                  setNotice(null);
                }}
              />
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
            disabled={!dirty || saving || !('body' in read)}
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
