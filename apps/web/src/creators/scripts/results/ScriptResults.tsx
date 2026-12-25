import type {
  CreatorId,
  ScriptPerformanceDays,
  ScriptPerformanceDto,
  ScriptStepPerformance,
} from '@impera/contracts';
import { useId, useState, type JSX } from 'react';

import { MOMENT_LABELS } from '../model';

import { useScriptResults } from './api';
import {
  bestOf,
  compares,
  perFanText,
  percentText,
  startOf,
  stepName,
  totalText,
  weakestStep,
} from './model';
import './results.css';

import { Segment } from '@/creators/persona/fields';
import { useFloatingTip, type FloatingTip } from '@/shell/figures/tip';
import { Failure, SkeletonCard } from '@/shell/states';

const PERIODS: readonly { readonly value: `${ScriptPerformanceDays}`; readonly label: string }[] = [
  { value: '7', label: '7 jours' },
  { value: '30', label: '30 jours' },
  { value: '90', label: '90 jours' },
];
const DAYS: Readonly<Record<`${ScriptPerformanceDays}`, ScriptPerformanceDays>> = {
  '7': 7,
  '30': 30,
  '90': 90,
};

/**
 * Créatrices › Contenu › Scripts › Résultats (ADR 0129, sous-lot 4c), the owner's and her managers': what each script
 * in Reveal brings per fan, and at which paid step the fans stop. A figure is a rate only once enough fans played it.
 */
export function ScriptResults({
  creatorId,
  creatorName,
}: {
  creatorId: CreatorId;
  creatorName: string;
}): JSX.Element {
  const [period, setPeriod] = useState<`${ScriptPerformanceDays}`>('30');
  const read = useScriptResults(creatorId, DAYS[period]);
  const best = read.data === undefined ? null : bestOf(read.data);
  // The only one with a figure: it says what it brings, never that it leads.
  const alone = read.data !== undefined && !compares(read.data);
  const tip = useFloatingTip();
  return (
    <section className="ps-page rs-page" aria-label={`Résultats des scripts de ${creatorName}`}>
      <div className="rs-head">
        <div>
          <p className="ps-muted">Ce que rapportent ses scripts</p>
          <h2 className="nv-h2 rs-answer">
            {best === null
              ? 'Pas encore de quoi comparer'
              : alone
                ? `${best.name} rapporte ${perFanText(best) ?? ''} par fan`
                : `${best.name} rapporte le plus`}
          </h2>
          {read.data === undefined || read.data.scripts.length === 0 ? null : (
            <p className="ps-muted nv-num">
              {best === null
                ? `Il faut ${String(read.data.minFans)} fans par script.`
                : `${alone ? 'Sur' : `${perFanText(best) ?? ''} par fan sur`} ${period} jours. Ce que les fans ont payé, avant la part de Reveal.`}
            </p>
          )}
        </div>
        <Segment label="Période" options={PERIODS} value={period} onChange={setPeriod} />
      </div>
      {read.data === undefined ? (
        read.isError ? (
          <Failure title="Les résultats ne se chargent pas" onRetry={() => void read.refetch()} />
        ) : (
          <SkeletonCard />
        )
      ) : read.data.scripts.length === 0 ? (
        <p className="nv-plate rs-none">
          Aucun de ses scripts n’est encore reconnu dans Reveal. Ses résultats apparaîtront ici dès le premier
          fan.
        </p>
      ) : (
        <ul className="rs-list" aria-busy={read.isPlaceholderData}>
          {read.data.scripts.map((script) => (
            <ScriptCard key={script.id} script={script} minFans={read.data.minFans} tip={tip} />
          ))}
        </ul>
      )}
      {tip.element}
    </section>
  );
}

function ScriptCard({
  script,
  minFans,
  tip,
}: {
  script: ScriptPerformanceDto;
  minFans: number;
  tip: FloatingTip;
}): JSX.Element {
  const id = useId();
  const perFan = perFanText(script);
  const paid = script.steps.filter((step) => step.paid);
  const weak = weakestStep(script.steps);
  return (
    <li className="nv-plate rs-card" aria-labelledby={id}>
      <div className="rs-card__top">
        <div>
          <h3 id={id} className="nv-h3">
            {script.name}
          </h3>
          <p className="ps-muted nv-num">
            {script.moment === null ? '' : `${MOMENT_LABELS[script.moment]} · `}
            {totalText(script)}
          </p>
        </div>
        {perFan === null ? null : (
          <p className="rs-perfan nv-num">
            <b>{perFan}</b> par fan
          </p>
        )}
      </div>
      {perFan === null ? (
        <p className="ps-muted">
          {script.fans === 0
            ? 'Aucun fan ne l’a reçu sur la période.'
            : `Pas assez de données : ${String(script.fans)} sur ${String(minFans)} fans.`}
        </p>
      ) : paid.length === 0 ? null : (
        <ol className="rs-steps">
          {paid.map((step) => (
            <StepLine key={step.rank} step={step} start={startOf(paid)} weak={step === weak} tip={tip} />
          ))}
        </ol>
      )}
    </li>
  );
}

/** One paid step on the scale of the fans it all starts from: pale, those who received it; in ink, those who bought. */
function StepLine({
  step,
  start,
  weak,
  tip,
}: {
  step: ScriptStepPerformance;
  start: number;
  weak: boolean;
  tip: FloatingTip;
}): JSX.Element {
  const rate = step.purchaseRate === null ? null : percentText(step.purchaseRate);
  return (
    <li
      className="rs-step"
      tabIndex={0}
      {...tip.bind(
        {
          title: stepName(step),
          rows: [
            ['L’ont reçue', String(step.sent)],
            ['Ont acheté', String(step.bought)],
            ['Convaincus', rate ?? 'trop peu pour un taux'],
          ],
        },
        { inside: true, still: true },
      )}
    >
      <span className="rs-step__name">{stepName(step)}</span>
      <span
        className="rs-step__bar"
        aria-hidden="true"
        style={{ '--rs-sent': step.sent / start, '--rs-bought': step.bought / start }}
      >
        <i />
        <b />
      </span>
      <span className="rs-step__rate nv-num">
        {`${String(step.bought)} sur ${String(step.sent)}`}
        {rate === null ? null : <b>{rate}</b>}
      </span>
      {weak ? (
        <span className="rs-step__weak">L’étape qui convainc le moins</span>
      ) : rate === null ? (
        <span className="rs-step__weak">Trop peu pour un taux</span>
      ) : null}
    </li>
  );
}
