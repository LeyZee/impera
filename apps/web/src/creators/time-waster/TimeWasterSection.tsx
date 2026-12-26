import type { CreatorId, TimeWasterSetting } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useState, type JSX } from 'react';

import '../fan-tiers/fan-tiers.css';
import './time-waster.css';

import { saveTimeWaster, timeWasterKey, useTimeWaster } from './api';
import {
  MEASURE_KEYS,
  RULE_KEYS,
  daysText,
  missingText,
  paceLine,
  provenText,
  ruleOf,
  ruleTextsOf,
  type RuleKey,
  type RuleRead,
  type RuleTexts,
} from './model';

import { Fold } from '@/shell/Fold';
import { Failure, SkeletonCard } from '@/shell/states';

/**
 * Créatrices › Compte › Time waster (ADR 0135), the owner's alone: from when a fan who never buys gets a rarer
 * attention, how rare at each of the two levels, and how its effect is measured. Empty, nobody is one.
 */
export function TimeWasterSection({ creatorId }: { creatorId: CreatorId }): JSX.Element {
  const read = useTimeWaster(creatorId);
  if (read.data === undefined)
    return read.isError ? <Failure onRetry={() => void read.refetch()} /> : <SkeletonCard />;
  return <RuleForm key={JSON.stringify(read.data)} creatorId={creatorId} rule={read.data} />;
}

function RuleForm({
  creatorId,
  rule,
}: {
  creatorId: CreatorId;
  rule: TimeWasterSetting | null;
}): JSX.Element {
  const id = useId();
  const client = useQueryClient();
  const initial = ruleTextsOf(rule);
  const [texts, setTexts] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [removing, setRemoving] = useState(false);
  const read = ruleOf(texts);
  const missing = missingText(texts);
  const stopped = rule?.stoppedAt !== undefined;
  const dirty = [...RULE_KEYS, ...MEASURE_KEYS].some((key) => texts[key] !== initial[key]);

  const send = async (settings: Parameters<typeof saveTimeWaster>[1]): Promise<void> => {
    setBusy(true);
    setFailed(false);
    const ok = await saveTimeWaster(creatorId, settings);
    setBusy(false);
    setFailed(!ok);
    if (ok) await client.invalidateQueries({ queryKey: timeWasterKey(creatorId) });
  };

  const line = (label: string, unit: string, ...keys: readonly [RuleKey, RuleKey?]): JSX.Element => (
    <Line
      id={id}
      label={label}
      unit={unit}
      boxes={keys
        .filter((key) => key !== undefined)
        .map((key) => ({ key, value: texts[key], problem: problemOf(key, texts, read) }))}
      disabled={busy}
      onChange={(key, value) => {
        setTexts({ ...texts, [key]: value });
        setFailed(false);
      }}
    />
  );
  const pace = (level: 'slowed' | 'dormant'): string | null =>
    'settings' in read
      ? paceLine(read.settings[`${level}DelayMinutes`], read.settings[`${level}RepliesPerDay`])
      : null;

  return (
    <section className="nv-plate ft-card" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="nv-h2 ft-title">
        Time waster
      </h2>
      <p className="ft-lead">
        Un fan qui parle beaucoup et n’achète jamais : Lyah lui répond plus rarement, sans jamais lui
        reprocher l’argent. Un achat ou un pourboire, et il retrouve son rythme normal.
      </p>
      {stopped ? (
        <p className="nv-note nv-note--warn" role="status">
          <strong>La règle s’est arrêtée seule</strong> Trop de fans ralentis sont partis. Tout le monde a
          retrouvé son rythme normal. Ajuste-la puis enregistre pour la relancer.
        </p>
      ) : null}
      <form
        className="tw-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if ('settings' in read) void send(read.settings);
        }}
      >
        <fieldset className="tw-group">
          <legend className="nv-h3">Premier signe</legend>
          <p className="ft-lead">Il laisse passer les scripts qu’elle lui envoie, sans jamais rien payer.</p>
          {line('À partir de', 'scripts', 'scripts')}
          {line('Elle attend avant de répondre', 'min', 'slowedMin', 'slowedMax')}
          {line('Réponses au plus', 'par jour', 'slowedDay')}
          {pace('slowed') === null ? null : <p className="tw-answer nv-num">{pace('slowed')}</p>}
        </fieldset>
        <fieldset className="tw-group">
          <legend className="nv-h3">Avéré</legend>
          <p className="ft-lead">
            {provenText(texts.scripts)}, et il marchande, met la pression ou réclame du gratuit. S’il
            s’excuse, il revient au premier signe.
          </p>
          {line('Elle attend avant de répondre', 'min', 'dormantMin', 'dormantMax')}
          {line('Réponses au plus', 'par jour', 'dormantDay')}
          {pace('dormant') === null ? null : <p className="tw-answer nv-num">{pace('dormant')}</p>}
        </fieldset>
        <fieldset className="tw-group">
          <legend className="nv-h3">S’il réclame une preuve que c’est bien elle</legend>
          {line('Elle refuse s’il ne paie rien depuis', 'heures', 'hours')}
          {daysText(texts.hours) === null ? null : (
            <p className="tw-answer nv-num">{daysText(texts.hours)}</p>
          )}
        </fieldset>
        <div className="folds tw-measure">
          <Fold
            title="Vérifier que ça ne les fait pas fuir"
            sum={rule?.measure === undefined ? 'Pas mesuré' : 'Mesuré'}
          >
            <p className="ft-lead">
              Une part des mêmes fans, tirée au hasard, garde son rythme normal. Si les autres partent
              nettement plus, la règle s’arrête seule. Cases vides : rien n’est mesuré.
            </p>
            {line('Fans laissés à leur rythme', '%', 'control')}
            {line('Comparer quand chaque groupe a', 'fans', 'fans')}
            {line('Un fan est parti s’il se tait depuis', 'jours', 'gone')}
            {line('Arrêter si l’écart dépasse', 'points', 'points')}
          </Fold>
        </div>
        {removing ? (
          <div className="nv-confirm nv-swap" role="group" aria-label="Retirer la règle">
            <p>
              Plus aucun fan ne sera time waster : chacun retrouve son rythme normal à la prochaine réponse.
            </p>
            <div className="ft-actions">
              <button
                type="button"
                className="nv-btn nv-btn--soft"
                disabled={busy}
                onClick={() => void send(null)}
              >
                Retirer la règle
              </button>
              <button
                type="button"
                className="nv-btn nv-btn--plain"
                disabled={busy}
                onClick={() => {
                  setRemoving(false);
                }}
              >
                Annuler
              </button>
            </div>
          </div>
        ) : (
          <div className="ft-actions">
            {dirty && missing !== null ? (
              <p className="ft-problem tw-missing" role="status">
                {missing}
              </p>
            ) : null}
            <button
              type="submit"
              className="nv-btn nv-btn--neon"
              disabled={busy || !('settings' in read) || (!dirty && !stopped)}
              aria-busy={busy}
            >
              {busy ? 'Enregistrement…' : stopped ? 'Relancer la règle' : 'Enregistrer'}
            </button>
            {rule === null ? null : (
              <button
                type="button"
                className="nv-btn nv-btn--plain"
                disabled={busy}
                onClick={() => {
                  setRemoving(true);
                }}
              >
                Retirer la règle
              </button>
            )}
            {failed ? (
              <span className="ft-problem" role="alert">
                Pas enregistré : réessaie dans un instant.
              </span>
            ) : null}
          </div>
        )}
      </form>
    </section>
  );
}

/** What a box says of what it holds; what is still empty is said once, beside « Enregistrer ». */
function problemOf(key: RuleKey, texts: RuleTexts, read: RuleRead): string | null {
  if (!('problems' in read)) return null;
  if (texts[key].trim() === '') return null;
  return read.problems[key] ?? null;
}

/** One line of the rule: what it says on the left, its box (or its two, « de … à … ») on the right. */
function Line({
  id,
  label,
  unit,
  boxes,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  unit: string;
  boxes: readonly { readonly key: RuleKey; readonly value: string; readonly problem: string | null }[];
  disabled: boolean;
  onChange: (key: RuleKey, value: string) => void;
}): JSX.Element {
  const [first, second] = boxes;
  const problem = boxes.find((box) => box.problem !== null)?.problem ?? null;
  return (
    <div className="tw-line">
      <label className="tw-line__label" htmlFor={`${id}-${first?.key ?? ''}`}>
        {label}
      </label>
      <span className="tw-line__boxes">
        {boxes.map((box) => (
          <span key={box.key} className="tw-line__box">
            {box === second ? <span className="ft-unit">à</span> : null}
            <input
              id={`${id}-${box.key}`}
              className="nv-glass nv-field__control nv-num tw-input"
              inputMode="numeric"
              autoComplete="off"
              value={box.value}
              disabled={disabled}
              aria-label={
                second === undefined ? undefined : `${label}, ${box === second ? 'au plus' : 'au moins'}`
              }
              aria-invalid={box.problem !== null}
              aria-describedby={box.problem === null ? undefined : `${id}-${first?.key ?? ''}-problem`}
              onChange={(event) => {
                onChange(box.key, event.target.value);
              }}
            />
          </span>
        ))}
        <span className="ft-unit tw-line__unit">{unit}</span>
      </span>
      {problem === null ? null : (
        <p id={`${id}-${first?.key ?? ''}-problem`} className="ft-problem tw-line__problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}
