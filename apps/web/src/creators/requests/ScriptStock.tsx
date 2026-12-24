import type { CreatorId, ScriptCadence } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { cadenceKey, setCadence } from './api';
import { stockLine, stockRuleOf, stockTextsOf, type StockKey } from './stock';

import { Fold } from '@/shell/Fold';
import { StateWord } from '@/shell/StateWord';

const BOXES: readonly (readonly [StockKey, string, string])[] = [
  ['stockActiveDays', 'Acheteur actif s’il a acheté depuis moins de', 'jours'],
  ['stockFloor', 'Il lui faut encore au moins', 'scripts neufs'],
  ['stockShare', 'Demander un script si ça manque à plus de', '% des acheteurs'],
];

/**
 * Her stock of scripts (ADR 0128 § C), under her cadence: how many are left to offer, and, for the owner, when a new
 * one is asked of her without waiting for the date. Empty, only « aucun script à proposer » asks one.
 */
export function ScriptStock({
  creatorId,
  cadence,
  isOwner,
}: {
  creatorId: CreatorId;
  cadence: ScriptCadence;
  isOwner: boolean;
}): JSX.Element | null {
  const line = stockLine(cadence);
  const state =
    line === null ? (
      'Pas encore compté'
    ) : (
      <StateWord tone={line.warn ? 'warn' : 'quiet'}>{line.text}</StateWord>
    );
  if (!isOwner)
    return (
      <p className="rq-stock__line">
        <span>Stock</span> {state}
      </p>
    );
  return (
    <div className="folds rq-stock">
      <Fold title="Stock" sum={state} long>
        <StockForm key={JSON.stringify(stockTextsOf(cadence))} creatorId={creatorId} cadence={cadence} />
      </Fold>
    </div>
  );
}

function StockForm({ creatorId, cadence }: { creatorId: CreatorId; cadence: ScriptCadence }): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const initial = stockTextsOf(cadence);
  const [texts, setTexts] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const read = stockRuleOf(texts);
  const dirty = BOXES.some(([key]) => texts[key] !== initial[key]);

  const save = async (): Promise<void> => {
    if (!('rule' in read)) return;
    setBusy(true);
    setError(null);
    const outcome = await setCadence(creatorId, { days: cadence.days, ...read.rule });
    setBusy(false);
    if (outcome.kind === 'ok') client.setQueryData(cadenceKey(creatorId), outcome.value);
    else setError(outcome.message);
  };

  return (
    <form
      className="rq-stock__form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p className="rq-hint rq-stock__lead">
        Un même script n’est jamais rejoué avec le même fan. Quand trop d’acheteurs ont presque tout vu, un
        script lui est demandé sans attendre la date. Cases vides : seulement s’il n’en reste aucun.
      </p>
      <div className="rq-stock__boxes">
        {BOXES.map(([key, label, unit]) => (
          <div key={key} className="rq-stock__box">
            <label htmlFor={`${id}-${key}`}>{label}</label>
            <span className="rq-stock__amount">
              <input
                id={`${id}-${key}`}
                className="nv-field__control rq-cadence__input nv-num"
                inputMode="numeric"
                autoComplete="off"
                value={texts[key]}
                disabled={busy}
                onChange={(event) => {
                  setTexts({ ...texts, [key]: event.target.value });
                  setError(null);
                }}
              />
              <span className="rq-cadence__unit">{unit}</span>
            </span>
          </div>
        ))}
      </div>
      {dirty && 'problem' in read ? (
        <p className="rq-error" role="alert">
          {read.problem}
        </p>
      ) : null}
      {error === null ? null : (
        <p className="rq-error" role="alert">
          {error}
        </p>
      )}
      {dirty ? (
        <button
          type="submit"
          className="nv-btn nv-btn--soft nv-btn--sm rq-stock__save"
          disabled={busy || !('rule' in read)}
        >
          Enregistrer
        </button>
      ) : null}
    </form>
  );
}
