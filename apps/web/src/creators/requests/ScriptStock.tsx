import type { CreatorId, ScriptCadence } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import { Part } from '../content/Part';

import { cadenceKey, setCadence, useCadence } from './api';
import { playableText, stockLine, stockRuleOf, stockTextsOf, type StockKey } from './stock';

import './requests.css';

import { Ring } from '@/shell/figures/figures';

/** « Demander un script à Lina quand plus de [40] % des acheteurs… »: the rule as one sentence, a box at each number. */
const KEYS: readonly StockKey[] = ['stockShare', 'stockActiveDays', 'stockFloor'];
const BOX_LABELS: Readonly<Record<StockKey, string>> = {
  stockShare: 'Part des acheteurs, en %',
  stockActiveDays: 'Acheteurs des derniers jours',
  stockFloor: 'Scripts à découvrir au moins',
};

/**
 * Her stock of scripts (ADR 0128 § C), a line of her week: how many of her buyers have almost seen it all, and, for the
 * owner, when a new script is asked of her without waiting for the date. Empty, only « aucun script à proposer » asks one.
 */
export function ScriptStock({
  creatorId,
  creatorName,
  isOwner,
}: {
  creatorId: CreatorId;
  creatorName: string;
  isOwner: boolean;
}): JSX.Element | null {
  const cadence = useCadence(creatorId).data;
  if (cadence === undefined) return null;
  const { stock } = cadence;
  const line = stockLine(cadence);
  const compared = stock !== null && stock.active > 0 && cadence.stockFloor !== null;
  return (
    <Part title="Stock de scripts" state={{ ...line, echoed: true }}>
      <div className="rq-stock">
        <div className="rq-stock__answer">
          {compared ? (
            <Ring
              share={stock.short / stock.active}
              label={`${String(stock.short)} acheteurs sur ${String(stock.active)}`}
              colour="var(--nv-ink)"
              className="rq-stock__ring"
            >
              {stock.short}/{stock.active}
            </Ring>
          ) : null}
          <div>
            <p className="rq-stock__lead nv-num">{line.text}</p>
            {stock === null || stock.playable === 0 || !compared ? null : (
              <p className="ps-muted nv-num">{playableText(stock.playable)}</p>
            )}
          </div>
        </div>
        {isOwner ? (
          <StockForm
            key={JSON.stringify(stockTextsOf(cadence))}
            creatorId={creatorId}
            creatorName={creatorName}
            cadence={cadence}
          />
        ) : null}
      </div>
    </Part>
  );
}

function StockForm({
  creatorId,
  creatorName,
  cadence,
}: {
  creatorId: CreatorId;
  creatorName: string;
  cadence: ScriptCadence;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const initial = stockTextsOf(cadence);
  const [texts, setTexts] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const read = stockRuleOf(texts);
  const dirty = KEYS.some((key) => texts[key] !== initial[key]);

  const save = async (): Promise<void> => {
    if (!('rule' in read)) return;
    setBusy(true);
    setError(null);
    const outcome = await setCadence(creatorId, { days: cadence.days, ...read.rule });
    setBusy(false);
    if (outcome.kind === 'ok') client.setQueryData(cadenceKey(creatorId), outcome.value);
    else setError(outcome.message);
  };

  const box = (key: StockKey, unit: string, before = ''): JSX.Element => (
    <span className="rq-stock__box">
      {before}
      <input
        id={`${id}-${key}`}
        className="nv-field__control rq-cadence__input nv-num"
        inputMode="numeric"
        autoComplete="off"
        aria-label={BOX_LABELS[key]}
        value={texts[key]}
        disabled={busy}
        onChange={(event) => {
          setTexts({ ...texts, [key]: event.target.value });
          setError(null);
        }}
      />
      {'\u00a0'}
      {unit}
    </span>
  );

  return (
    <form
      className="rq-stock__form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p className="rq-stock__rule">
        Demander un script à {creatorName} quand {box('stockShare', '%', 'plus de\u00a0')} des acheteurs des{' '}
        {box('stockActiveDays', 'derniers jours')} ont moins de {box('stockFloor', 'scripts')} à découvrir.
      </p>
      <p className="rq-hint">Cases vides : seulement quand il n’en reste aucun.</p>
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
