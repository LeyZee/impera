import { isSetupComplete } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX } from 'react';

import type { AgencyState } from '../model';

import { teamLine } from './team-line';

import { useOnDuty } from '@/scheduling/api';
import { AgencySetupBlock } from '@/setup/SetupBlocks';
import { useAgencySetup } from '@/setup/api';
import { agencyLines, progressOf } from '@/setup/model';
import { Icon } from '@/shell/Icon';
import { useWeekLine, WeekDoor } from '@/weekly-review/WeekReadyCard';

/**
 * What the agency runs now, in one strip of doors (« Le canal »): who is on post, the day's AI budget, his week,
 * and the setup still to finish. Each says its state and opens where it is handled; one with nothing to say is left out.
 */
export function AgencyNow({
  agency,
  forOwner,
}: {
  agency: AgencyState | null;
  /** The models, their budget and the setup are the owner's alone. */
  forOwner: boolean;
}): JSX.Element | null {
  const onDuty = useOnDuty(true).data;
  const steps = useAgencySetup(forOwner).data;
  const week = useWeekLine(forOwner);
  const [open, setOpen] = useState(false);
  const id = useId();
  const budget = agency?.budget ?? null;
  // A step that stops everything heads the page instead (Design, #1213).
  const setup =
    steps === undefined ||
    isSetupComplete(steps) ||
    steps.some((step) => step.blocking && step.state !== 'done')
      ? null
      : progressOf(agencyLines(steps));
  if (onDuty === undefined && budget === null && week === null && setup === null) return null;
  const budgetText = (
    <span className="cnl-now__text">
      <span className="cnl-now__name">Budget IA du jour</span>
      <span className="cnl-now__state nv-num" data-tone={budget?.tone}>
        {budget?.value}
      </span>
    </span>
  );
  return (
    <>
      <section className="nv-plate cnl-now" aria-label="L’agence maintenant">
        <h2 className="nv-h3 cnl-now__title">L’agence maintenant</h2>
        {onDuty === undefined ? null : (
          <Link to="/equipe/planning" className="cnl-now__door">
            <span className="cnl-now__text">
              <span className="cnl-now__name">Équipe</span>
              <span className="cnl-now__state">{teamLine(onDuty)}</span>
            </span>
            <Icon name="next" />
          </Link>
        )}
        {budget === null ? null : forOwner ? (
          <Link to="/reglages/modeles-ia" className="cnl-now__door">
            {budgetText}
            <Icon name="next" />
          </Link>
        ) : (
          <div className="cnl-now__door">{budgetText}</div>
        )}
        {week === null ? null : <WeekDoor line={week} />}
        {setup === null ? null : (
          <button
            type="button"
            className="cnl-now__door"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => {
              setOpen(!open);
            }}
          >
            <span className="cnl-now__text">
              <span className="cnl-now__name">Mise en route</span>
              <span className="cnl-now__state nv-num">
                {setup.done} étapes sur {setup.total}
              </span>
            </span>
            <Icon name="expand" />
          </button>
        )}
      </section>
      <div id={id} hidden={!open || setup === null}>
        {open ? <AgencySetupBlock place="bottom" /> : null}
      </div>
    </>
  );
}
