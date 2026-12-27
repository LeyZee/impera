import {
  isSetupComplete,
  type CreatorSetup,
  type CreatorSummary,
  type FanWaitingPage,
} from '@impera/contracts';
import type { JSX } from 'react';

import { creatorsSearch, type CreatorSheet } from '../search';

import { useCreatorsOverview } from './api';
import { listLinesOf } from './list-lines';
import { hasActivePersonaOf } from './model';
import '@/screens/dashboard/agency/owner.css';
import '@/screens/dashboard/agency/canal.css';
import './list.css';

import { agentStateOf, withPersona } from '@/agent/state';
import { useNow } from '@/scheduling/useNow';
import { CreatorsTable } from '@/screens/dashboard/agency/CreatorsTable';
import { Card } from '@/screens/dashboard/agency/Overview';
import { useAgencyInsights } from '@/screens/dashboard/agency/api';
import { DEFAULT_SELECTION } from '@/screens/dashboard/agency/period';
import { useAiOutage } from '@/screens/tracking/outage';
import { SetupLink } from '@/setup/SetupCard';
import { useCreatorSetups } from '@/setup/api';
import { creatorLines, nextInGroups, progressOf } from '@/setup/model';
import { Donut } from '@/shell/figures/figures';
import { useFloatingTip } from '@/shell/figures/tip';

/**
 * The list of Créatrices (« ok maquette », 23/12): one line per creator, the same as the Dashboard's, who waits first,
 * then her month; under it, for the owner, the next step of each « Mise en route ». A line opens her page on `sheet`,
 * where Lyah is paused, cut and lit again. What the reader may not see the server leaves out, and the line says
 * nothing of it.
 */
export function CreatorsList({
  creators,
  sheet,
  isOwner,
  readsMoney,
  waiting,
}: {
  creators: readonly CreatorSummary[];
  sheet: CreatorSheet;
  isOwner: boolean;
  /** The reader opens her Aperçu: her month is his to read. */
  readsMoney: boolean;
  /** Who waits for an answer, across her fans, when the reader opens them. */
  waiting?: FanWaitingPage | undefined;
}): JSX.Element {
  const now = useNow();
  const tip = useFloatingTip();
  const overview = useCreatorsOverview();
  const insights = useAgencyInsights(DEFAULT_SELECTION, null, readsMoney);
  const setups = useCreatorSetups(isOwner);
  const aiOutage = useAiOutage();
  const steps = new Map((setups.data ?? []).map((setup) => [setup.creatorId, setup] as const));
  const cards = new Map((overview.data ?? []).map((card) => [card.creatorId, card] as const));
  const states = new Map(
    creators.flatMap((creator) => {
      const card = cards.get(creator.id);
      return card === undefined
        ? []
        : [
            [
              creator.id,
              agentStateOf(
                { ...withPersona(card, hasActivePersonaOf(steps.get(creator.id))), aiOutage },
                creator.timezone,
                now,
              ),
            ] as const,
          ];
    }),
  );
  const starting = creators.flatMap((creator) => {
    const setup = steps.get(creator.id);
    return setup === undefined || isSetupComplete(setup.steps) ? [] : [{ creator, setup }];
  });
  return (
    <section className="cl-page" aria-label="Créatrices">
      {overview.isError || (readsMoney && insights.isError) ? (
        <p className="ps-muted cl-note" role="status">
          Les chiffres des créatrices ne se chargent pas : leurs fiches s’ouvrent quand même.
        </p>
      ) : null}
      <Card title={readsMoney ? 'Ce mois-ci' : 'Qui attend'}>
        <CreatorsTable
          lines={listLinesOf({ creators, cards, states, waiting, insights: insights.data, now })}
          days={insights.data?.days ?? []}
          monthly
          tip={tip}
          to={(id) => creatorsSearch(sheet, creators.find((one) => one.id === id)?.id ?? null)}
        />
      </Card>
      {starting.length === 0 ? null : (
        <Card title="Mise en route">
          <ul className="cl-starts">
            {starting.map(({ creator, setup }) => (
              <Start key={creator.id} creator={creator} setup={setup} />
            ))}
          </ul>
        </Card>
      )}
      {tip.element}
    </section>
  );
}

/** How far she is as a ring, her next step, and the way to where it is done; the whole list is on her page. */
function Start({ creator, setup }: { creator: CreatorSummary; setup: CreatorSetup }): JSX.Element {
  const lines = creatorLines(setup.creatorId, setup.steps);
  const { done, total } = progressOf(lines);
  // In its groups' order, as her page's « Mise en route » reads it: both name the same next step (audit UI 21/12).
  const next = nextInGroups(lines);
  return (
    <li className="cl-start">
      <Donut
        label={`${creator.displayName} : ${String(done)} étapes sur ${String(total)}`}
        of={total}
        tube={10}
        slices={[{ key: 'done', colour: 'var(--nv-ink)', value: done }]}
      >
        <span className="cl-start__count nv-num">
          {done}/{total}
        </span>
      </Donut>
      <div className="cl-start__words">
        <p className="cl-start__name">{creator.displayName}</p>
        {next === undefined ? null : <p className="cl-start__next">{next.label}</p>}
      </div>
      {next === undefined || next.target === null ? null : (
        <SetupLink
          target={next.target}
          className="nv-btn nv-btn--soft"
          label={`Continuer avec ${creator.displayName} : ${next.label}`}
        >
          Continuer
        </SetupLink>
      )}
    </li>
  );
}
