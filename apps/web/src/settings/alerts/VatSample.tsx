import { VAT_MIN_SALES_MAX, type VatSample as Sample } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { ALERTS_ERRORS, VAT_SAMPLE_QUERY_KEY, alertsErrorKind, saveVatSample, useVatSample } from './api';

import { Failure } from '@/shell/states';

/** « 1 vente » or « 12 ventes ». */
export const salesText = (count: number): string => `${String(count)} vente${count > 1 ? 's' : ''}`;

/** A whole number of sales within the contract's bounds, or `null`. */
export function parseSample(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d{1,5}$/.test(trimmed)) return null;
  const count = Number(trimmed);
  return count < 1 || count > VAT_MIN_SALES_MAX ? null : count;
}

/**
 * « TVA sur peu de ventes » (Charles, 04/12, L01-16), in Réglages › Alertes: pay always takes the VAT its platform read
 * on a fortnight; under this many sales read, « À faire » tells the owner that it rests on few. The owner sets it;
 * until then nothing is said (no threshold is written in the code). One sample for the whole agency.
 */
export function VatSample({ index }: { index: number }): JSX.Element {
  const sample = useVatSample();
  const queryClient = useQueryClient();
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState('');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const minSales = sample.data?.minSales ?? null;
  const parsed = parseSample(input);

  const save = async (next: Sample): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await saveVatSample(next);
      setEditing(false);
    } catch (reason) {
      setError(ALERTS_ERRORS[alertsErrorKind(reason)]);
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries({ queryKey: VAT_SAMPLE_QUERY_KEY });
    }
  };

  return (
    <li
      className="nv-plate al-line al-system nv-enter"
      style={{ '--nv-i': index + 1 }}
      aria-labelledby={`${id}-title`}
      data-off={sample.data !== undefined && minSales === null && !editing ? 'true' : undefined}
    >
      <div className="al-line__top">
        <div className="al-line__text">
          <p id={`${id}-title`} className="al-line__name">
            TVA sur peu de ventes
          </p>
          {minSales === null ? null : (
            <p className="al-line__meta">{`Moins de ${salesText(minSales)} lues sur la quinzaine, pour toute l’agence`}</p>
          )}
        </div>
        {sample.data === undefined || editing ? null : (
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            onClick={() => {
              setInput(minSales === null ? '' : String(minSales));
              setTouched(false);
              setError(null);
              setEditing(true);
            }}
          >
            {minSales === null ? 'Régler' : 'Changer'}
          </button>
        )}
      </div>
      <p className="al-line__does">
        La paie prend toujours la TVA que la plateforme a lue sur la quinzaine. Quand elle repose sur trop peu
        de ventes, «&nbsp;À faire&nbsp;» te le dit, avant la paie.
      </p>
      {sample.data === undefined ? (
        sample.isError ? (
          <Failure
            inline
            onRetry={() => {
              void sample.refetch();
            }}
          />
        ) : null
      ) : minSales === null && !editing ? (
        <p className="al-todo">
          <span className="al-todo__dot" aria-hidden="true" />
          <span>À régler : tant qu’aucun nombre n’est choisi, rien n’est dit.</span>
        </p>
      ) : null}
      {editing ? (
        <form
          className="al-delay"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setTouched(true);
            if (parsed !== null) void save({ minSales: parsed });
          }}
        >
          <div className="nv-field" data-invalid={touched && parsed === null ? 'true' : undefined}>
            <label className="nv-field__label" htmlFor={`${id}-count`}>
              Ventes lues sous lesquelles prévenir
            </label>
            <div className="al-delay__row">
              <input
                id={`${id}-count`}
                className="nv-field__control nv-glass nv-num al-delay__input"
                inputMode="numeric"
                autoComplete="off"
                data-autofocus
                value={input}
                aria-invalid={touched && parsed === null}
                aria-describedby={`${id}-hint`}
                onChange={(event) => {
                  setInput(event.target.value);
                }}
              />
              ventes
            </div>
            <p id={`${id}-hint`} className={touched && parsed === null ? 'ps-error' : 'ps-muted'}>
              {touched && parsed === null
                ? `Un nombre de ventes entre 1 et ${VAT_MIN_SALES_MAX.toLocaleString('fr-FR')}.`
                : 'Un compte dont la quinzaine compte moins de ventes lues que ce nombre prend une ligne dans «\u00a0À faire\u00a0». La paie ne change pas.'}
            </p>
          </div>
          <div className="al-line__actions">
            <button type="submit" className="nv-btn nv-btn--neon nv-btn--sm" disabled={busy} aria-busy={busy}>
              {busy ? 'Enregistrement…' : 'Enregistrer'}
            </button>
            {minSales === null ? null : (
              <button
                type="button"
                className="nv-btn nv-btn--plain nv-btn--sm"
                disabled={busy}
                onClick={() => void save({ minSales: null })}
              >
                Ne plus prévenir
              </button>
            )}
            <button
              type="button"
              className="nv-btn nv-btn--plain nv-btn--sm"
              disabled={busy}
              onClick={() => {
                setEditing(false);
              }}
            >
              Annuler
            </button>
          </div>
        </form>
      ) : null}
      {error === null ? null : (
        <p className="ps-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
