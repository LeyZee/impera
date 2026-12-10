import type { CreatorId, FanWishTier, FanWishesSetting } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { Field, SwitchRow } from '../persona/fields';

import { fanWishesKey, saveFanWishesSetting, useFanWishes } from './api';
import { settingOfTexts, WISH_TIER_LABELS, WISH_TIERS } from './model';
import './wishes.css';

/**
 * Créatrices › Contenu › Envies › Réglages des envies (ADR 0184), the owner's alone: on or off, and the three numbers the code never
 * gives (rule 8 bis). The view Scripts › Envies says what is counted and sends here, as the validated mockup did.
 */
export function FanWishesSettingSection({ creatorId }: { creatorId: CreatorId }): JSX.Element | null {
  const read = useFanWishes(creatorId);
  if (read.data === undefined) return null;
  const { setting } = read.data;
  return <SettingForm key={JSON.stringify(setting)} creatorId={creatorId} initial={setting} />;
}

function SettingForm({
  creatorId,
  initial,
}: {
  creatorId: CreatorId;
  initial: FanWishesSetting;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const [enabled, setEnabled] = useState(initial.enabled);
  const [tier, setTier] = useState<FanWishTier | null>(initial.fromTier);
  const [texts, setTexts] = useState({
    windowDays: initial.windowDays === null ? '' : String(initial.windowDays),
    minFans: initial.minFans === null ? '' : String(initial.minFans),
  });
  const [notice, setNotice] = useState<{ ok: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const setting = settingOfTexts(enabled, texts, tier);
  const dirty = setting === null || JSON.stringify(setting) !== JSON.stringify(initial);

  async function save(): Promise<void> {
    if (setting === null) return;
    setSaving(true);
    const ok = await saveFanWishesSetting(creatorId, setting);
    setSaving(false);
    setNotice({ ok });
    if (ok) await client.invalidateQueries({ queryKey: fanWishesKey(creatorId) });
  }

  return (
    <section className="nv-plate ew-setting" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="nv-h2 ew-setting__title">
        Envies des fans
      </h2>
      <p className="ew-setting__lead">
        Ce que ses payeurs demandent, face à ses scripts, dans Scripts › Envies. Chaque nombre est le tien :
        tant qu’un manque, rien n’est proposé.
      </p>
      <form
        className="ew-fields"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <SwitchRow
          label="Compter les envies de ses fans"
          detail="Éteint, rien n’est compté ni proposé."
          checked={enabled}
          onChange={(checked) => {
            setEnabled(checked);
            setNotice(null);
          }}
        />
        <div className="ew-numbers">
          <Field label="Envies notées depuis (jours)" id={`${id}-window`}>
            <input
              id={`${id}-window`}
              className="nv-glass nv-field__control ps-input"
              inputMode="numeric"
              autoComplete="off"
              value={texts.windowDays}
              disabled={saving}
              onChange={(event) => {
                setTexts({ ...texts, windowDays: event.target.value });
                setNotice(null);
              }}
            />
          </Field>
          <Field label="Fans sans script pour qu’une envie soit à tourner" id={`${id}-fans`}>
            <input
              id={`${id}-fans`}
              className="nv-glass nv-field__control ps-input"
              inputMode="numeric"
              autoComplete="off"
              value={texts.minFans}
              disabled={saving}
              onChange={(event) => {
                setTexts({ ...texts, minFans: event.target.value });
                setNotice(null);
              }}
            />
          </Field>
        </div>
        <div className="ew-tiers">
          <span className="ew-tiers__label" id={`${id}-tier`}>
            Compter à partir de
          </span>
          <div className="ew-tiers__row" role="radiogroup" aria-labelledby={`${id}-tier`}>
            {WISH_TIERS.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={tier === value}
                className="nv-chip"
                disabled={saving}
                onClick={() => {
                  setTier(value);
                  setNotice(null);
                }}
              >
                {WISH_TIER_LABELS[value]}
              </button>
            ))}
          </div>
        </div>
        {setting === null ? (
          <p className="nv-note nv-note--warn" role="alert">
            Un nombre entier, à partir de 1, ou vide.
          </p>
        ) : null}
        {notice !== null && !notice.ok ? (
          <p className="nv-note nv-note--danger" role="alert">
            Pas enregistré : réessaie dans un instant.
          </p>
        ) : null}
        <div className="ew-actions">
          <button
            type="submit"
            className="nv-btn nv-btn--neon"
            disabled={!dirty || saving || setting === null}
          >
            {saving ? 'Enregistrement…' : 'Enregistrer'}
          </button>
          {notice?.ok === true ? (
            <span className="ew-notice" role="status">
              Réglage enregistré.
            </span>
          ) : null}
        </div>
      </form>
    </section>
  );
}
