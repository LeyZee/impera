import type { CreatorId, CreatorSummary } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { AgendaSection } from '../agenda/AgendaSection';
import { BackTo, Door, Part } from '../content/Part';
import { IdeasSection } from '../ideas/IdeasSection';
import { useIdeas } from '../ideas/api';
import { useCreatorsOverview } from '../overview/api';
import { ideasSum, requestsState } from '../overview/sheet-model';
import { RequestsSection } from '../requests/RequestsSection';
import { ScriptStock } from '../requests/ScriptStock';
import { useCadence } from '../requests/api';
import { creatorsSearch, type CreatorSheet } from '../search';
import { ShootSection } from '../shoot/ShootSection';
import { useRhythm } from '../shoot/api';
import { linesOf, loadOf, minutesWords } from '../shoot/model';

import './week-tab.css';

import { dayOf } from '@/scheduling/time';
import { Ring } from '@/shell/figures/figures';

/**
 * Semaine, a tab of her sheet (« ok maquette », 23/12): her seven days first, with what the agency proposed and asked;
 * then her shooting rhythm, her ideas of the day and what is asked of her, one line each. Her ideas and her rhythm open
 * on a page of their own, at the address they always had.
 */
export function WeekTab({
  creator,
  shown,
  sheets,
  isOwner,
  day = null,
}: {
  creator: CreatorSummary;
  shown: CreatorSheet;
  sheets: readonly CreatorSheet[];
  isOwner: boolean;
  /** A day of the week it opens on; null, this week. */
  day?: string | null;
}): JSX.Element {
  const { id, displayName: name, timezone } = creator;
  if (shown === 'shoot' || shown === 'ideas')
    return (
      <div className="cr-stack">
        {sheets.includes('agenda') ? <BackTo label="Semaine" search={creatorsSearch('agenda', id)} /> : null}
        {shown === 'shoot' ? (
          <ShootSection creatorId={id} creatorName={name} timezone={timezone} />
        ) : (
          <IdeasSection creatorId={id} creatorName={name} timezone={timezone} />
        )}
      </div>
    );
  return (
    <div className="cr-stack">
      {sheets.includes('agenda') ? (
        <AgendaSection
          creatorId={id}
          creatorName={name}
          timezone={timezone}
          canValidate={isOwner}
          canAsk={sheets.includes('requests')}
          day={day}
        />
      ) : null}
      {sheets.includes('shoot') ? <RhythmCard creatorId={id} /> : null}
      {sheets.includes('requests') ? (
        <ScriptStock creatorId={id} creatorName={name} isOwner={isOwner} />
      ) : null}
      {sheets.includes('ideas') ? <IdeasDoor creatorId={id} timezone={timezone} /> : null}
      {sheets.includes('requests') ? (
        <RequestsPart creator={creator} isOwner={isOwner} open={shown === 'requests'} />
      ) : null}
    </div>
  );
}

/** Her shooting rhythm: what a week asks of her against the time she has, amber once it asks more. */
function RhythmCard({ creatorId }: { creatorId: CreatorId }): JSX.Element | null {
  const rhythm = useRhythm(creatorId).data;
  const cadence = useCadence(creatorId).data;
  if (rhythm === undefined) return null;
  if (rhythm === null)
    return (
      <Door
        title="Son rythme de tournage"
        state={{ text: 'À régler', warn: true }}
        search={creatorsSearch('shoot', creatorId)}
      />
    );
  const load = loadOf(rhythm, linesOf(rhythm, { kind: 'template' }, null, cadence?.days ?? null), null);
  const over = load.over > 0;
  const percent = load.capacity === 0 ? 0 : Math.round((load.asked / load.capacity) * 100);
  return (
    <section className="nv-plate nv-plate--pad wt-rhythm" aria-labelledby="wt-rhythm-title">
      <Ring
        className="wt-rhythm__ring"
        share={percent / 100}
        label={`${String(percent)} % de son temps de tournage`}
        colour={over ? 'var(--nv-warning)' : 'var(--nv-ink)'}
      >
        {percent}&nbsp;%
      </Ring>
      <div className="wt-rhythm__words">
        <h2 className="nv-h3" id="wt-rhythm-title">
          Son rythme de tournage
        </h2>
        <p className="wt-rhythm__answer nv-num">
          {minutesWords(load.asked)} demandées sur {minutesWords(load.capacity)}
        </p>
        <p className="ps-muted">
          {over
            ? 'C’est plus que ce que ses jours tiennent.'
            : 'Sa semaine se prépare le dimanche à partir de 18 h, puis se relit ici.'}
        </p>
      </div>
      <Link to="/creatrices" search={creatorsSearch('shoot', creatorId)} className="nv-btn nv-btn--soft">
        Changer le rythme
      </Link>
    </section>
  );
}

function IdeasDoor({ creatorId, timezone }: { creatorId: CreatorId; timezone: string }): JSX.Element {
  const ideas = useIdeas(creatorId, dayOf(new Date(), timezone));
  return (
    <Door
      title="Ses idées du jour"
      state={ideasSum(ideas.data)}
      search={creatorsSearch('ideas', creatorId)}
    />
  );
}

function RequestsPart({
  creator,
  isOwner,
  open,
}: {
  creator: CreatorSummary;
  isOwner: boolean;
  open: boolean;
}): JSX.Element {
  const overview = useCreatorsOverview();
  const card = overview.data?.find((one) => one.creatorId === creator.id);
  return (
    <Part
      title="Tout ce qu’on lui a demandé"
      state={requestsState(card?.requests, dayOf(new Date(), creator.timezone))}
      open={open}
    >
      <RequestsSection
        creatorId={creator.id}
        creatorName={creator.displayName}
        timezone={creator.timezone}
        isOwner={isOwner}
      />
    </Part>
  );
}
