import type { ReleaseDays } from '@impera/contracts';
import { useId, useState, type JSX } from 'react';

import { BestHour } from './BestHour';
import { saveReleaseSettings, useDaysGesture } from './api';
import { draftOf, verdictOf, type SettingsDraft } from './days';
import { PART_WORDS } from './model';

import { TimeField, useUnreadableTimes } from '@/scheduling/TimeField';
import { Weekdays } from '@/screens/agenda/AddDialog';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';

const HOURS = [
  ['storyMinute', PART_WORDS.story],
  ['postMinute', PART_WORDS.post],
  ['massDmMinute', PART_WORDS.mass_dm],
] as const;

/** What its review counts (ADR 0205 § 8), each a number of days; empty: not said. */
const REVIEW = [
  ['reviewDays', 'Le bilan arrive après'],
  ['quietDays', 'Un fan ne parle plus après'],
] as const;

/** The days and hours of her releases (« OK maquette », Charles, 24/12): what they give is said before saving. */
export function DaysDialog({ creator, onClose }: { creator: ReleaseDays; onClose: () => void }): JSX.Element {
  const id = useId();
  const { busy, refusal, run } = useDaysGesture();
  const [draft, setDraft] = useState<SettingsDraft>(() => draftOf(creator.settings));
  const { unreadable, onUnreadable } = useUnreadableTimes();
  const { text, wrong, settings } = verdictOf(draft, creator, unreadable);
  const set = (patch: Partial<SettingsDraft>): void => {
    setDraft((before) => ({ ...before, ...patch }));
  };
  return (
    <Dialog title={`Les sorties de ${creator.creatorName}`} busy={busy} onClose={onClose}>
      <form
        className="rl-edit"
        onSubmit={(event) => {
          event.preventDefault();
          if (settings === null || busy) return;
          void run(() => saveReleaseSettings(creator.creatorId, settings)).then((saved) => {
            if (saved) onClose();
          });
        }}
      >
        <Weekdays
          short
          value={draft.days}
          invalid={false}
          onChange={(days) => {
            set({ days });
          }}
        />
        <div role="group" aria-labelledby={`${id}-hours`}>
          <span className="nv-field__label" id={`${id}-hours`}>
            {`Heures, à l’horloge de ${creator.creatorName}`}
          </span>
          <div className="rl-hours">
            {HOURS.map(([field, { name, icon }]) => (
              <div key={field} className="rl-hours__one">
                <span aria-hidden="true">
                  <Icon name={icon} />
                  {name}
                </span>
                <TimeField
                  value={draft[field]}
                  label={`Heure, ${name}`}
                  spoken
                  placeholder="-- h --"
                  disabled={busy}
                  onChange={(minute) => {
                    set({ [field]: minute });
                  }}
                  onUnreadable={onUnreadable}
                />
              </div>
            ))}
          </div>
        </div>
        {/* Her hours are all there and read well: only then is another one worth saying. */}
        {settings === null || settings.days.length === 0 ? null : (
          <BestHour
            creatorId={creator.creatorId}
            days={settings.days}
            massDmMinute={settings.massDmMinute}
            onTake={(massDmMinute) => {
              set({ massDmMinute });
            }}
          />
        )}
        <div role="group" aria-labelledby={`${id}-review`}>
          <span className="nv-field__label" id={`${id}-review`}>
            Bilan d’une sortie
          </span>
          {REVIEW.map(([field, label]) => (
            <label key={field} className="rl-count">
              <span>{label}</span>
              <input
                className="nv-field__control nv-glass nv-num"
                type="text"
                inputMode="numeric"
                maxLength={3}
                placeholder="--"
                value={draft[field] ?? ''}
                disabled={busy}
                onChange={(event) => {
                  const digits = event.target.value.replaceAll(/\D/gu, '');
                  set({ [field]: digits === '' ? null : Number(digits) });
                }}
              />
              <span>jours</span>
            </label>
          ))}
        </div>
        <div>
          <p className="rl-verdict nv-num" role="status" data-tone={wrong ? 'warn' : undefined}>
            {text}
          </p>
          <p className="rl-note">L’IA écrit les textes, 10 centimes au plus par sortie, estimés</p>
        </div>
        {refusal === null ? null : (
          <p className="nv-note nv-note--warn" role="alert">
            {refusal}
          </p>
        )}
        <div className="tm-dialog__foot">
          <button type="button" className="nv-btn nv-btn--plain" disabled={busy} onClick={onClose}>
            Annuler
          </button>
          <button
            type="submit"
            className="nv-btn nv-btn--neon"
            disabled={settings === null || busy}
            aria-busy={busy}
          >
            Enregistrer
          </button>
        </div>
      </form>
    </Dialog>
  );
}
