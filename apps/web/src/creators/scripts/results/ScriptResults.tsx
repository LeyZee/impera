import type {
  CreatorId,
  ScriptPerformanceDays,
  ScriptPerformanceDto,
  ScriptStepPerformance,
} from '@impera/contracts';
import { useId, useState, type JSX } from 'react';

import { MOMENT_LABELS } from '../model';

import { useScriptResults } from './api';
import { bestOf, perFanText, percentText, stepName, totalText, weakestStep } from './model';
import './results.css';

import { Segment } from '@/creators/persona/fields';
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
  return (
    <section className="ps-page rs-page" aria-label={`Résultats des scripts de ${creatorName}`}>
      <div className="rs-head">
        <div>
          <h2 className="nv-h2">Ce que rapportent ses scripts</h2>
          {read.data === undefined || read.data.scripts.length === 0 ? null : (
            <p className="ps-muted">
              {best === null
                ? `Pas encore de quoi comparer : il faut ${String(read.data.minFans)} fans par script.`
                : `${best.name} est en tête, ${perFanText(best) ?? ''} par fan.`}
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
            <ScriptCard key={script.id} script={script} minFans={read.data.minFans} />
          ))}
        </ul>
      )}
    </section>
  );
}

function ScriptCard({ script, minFans }: { script: ScriptPerformanceDto; minFans: number }): JSX.Element {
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
            ? 'Joué avec personne sur la période.'
            : `Pas assez de données : ${String(script.fans)} sur ${String(minFans)} fans.`}
        </p>
      ) : paid.length === 0 ? null : (
        <ol className="rs-steps">
          {paid.map((step) => (
            <StepLine key={step.rank} step={step} weak={step === weak} />
          ))}
        </ol>
      )}
    </li>
  );
}

function StepLine({ step, weak }: { step: ScriptStepPerformance; weak: boolean }): JSX.Element {
  return (
    <li className="rs-step">
      <span className="rs-step__name">{stepName(step)}</span>
      {step.purchaseRate === null ? (
        <span className="rs-step__few">Pas assez de données</span>
      ) : (
        <span className="rs-step__bar" aria-hidden="true">
          <i style={{ '--rs-w': step.purchaseRate }} />
        </span>
      )}
      <span className="rs-step__rate nv-num">
        {step.purchaseRate === null ? null : <b>{percentText(step.purchaseRate)}</b>}{' '}
        {`${String(step.bought)} sur ${String(step.sent)}`} ont acheté
      </span>
      {weak ? <span className="rs-step__weak">C’est là qu’ils s’arrêtent le plus.</span> : null}
    </li>
  );
}
