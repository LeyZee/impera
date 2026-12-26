import type { CreatorId, ReleaseDays } from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX } from 'react';

import { DaysDialog } from './DaysDialog';
import { readDaysAgain, useReleaseDays } from './api';
import { chosenDays, lineOf, rowsOf, sessionAsked } from './days';
import './releases.css';

import { useCreators } from '@/creators/api';
import { AskDialog } from '@/creators/requests/RequestsSection';
import { creatorsSearch } from '@/creators/search';
import { dayOf } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { Failure } from '@/shell/states';

const focused = (node: HTMLElement | null): void => node?.focus();

/** The one creator whose days nobody ever chose: the page then asks for them first. */
export const neverSet = (creators: readonly ReleaseDays[] | undefined): boolean =>
  creators?.length === 1 && creators[0]?.settings === null;

/**
 * Diffusion › À publier: when her releases go out, the next one, or the session it lacks (« OK maquette », Charles,
 * 24/12). One creator: one line. Several: one card, a row each, those that lack something first.
 */
export function DaysSection({
  days,
  lit,
}: {
  days: ReturnType<typeof useReleaseDays>;
  /** « Choisir les jours » is the screen's one neon; false when a card already has it. */
  lit: boolean;
}): JSX.Element | null {
  const title = useId();
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState<CreatorId | null>(null);
  const [asking, setAsking] = useState<CreatorId | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const now = useNow();
  const client = useQueryClient();
  if (days.isError)
    return (
      <Failure
        title="Les jours de sortie ne se lisent pas"
        onRetry={() => {
          void days.refetch();
        }}
      />
    );
  const creators = days.data ?? [];
  const [first] = creators;
  if (first === undefined) return null;
  const alone = creators.length === 1;
  const { shown, folded } = rowsOf(creators);
  const changed = creators.find((one) => one.creatorId === changing);
  const asked = creators.find((one) => one.creatorId === asking);
  const row = (creator: ReleaseDays): JSX.Element => (
    <DaysRow
      key={creator.creatorId}
      creator={creator}
      alone={alone}
      onChange={() => {
        setChanging(creator.creatorId);
      }}
      onAsk={() => {
        setNotice(null);
        setAsking(creator.creatorId);
      }}
    />
  );
  return (
    <section
      className="nv-plate nv-plate--pad rl-days"
      aria-labelledby={alone ? undefined : title}
      aria-label={alone ? `Les sorties de ${first.creatorName}` : undefined}
    >
      {neverSet(creators) ? (
        <NeverSet
          creator={first}
          lit={lit}
          onChoose={() => {
            setChanging(first.creatorId);
          }}
        />
      ) : alone ? (
        row(first)
      ) : (
        <>
          <h2 id={title} className="nv-h2">
            Les jours de sortie
          </h2>
          <div className="rl-days__rows">
            {shown.map(row)}
            {open ? folded.map(row) : null}
          </div>
          {folded.length === 0 ? null : (
            <button
              type="button"
              className="rl-days__more nv-num"
              aria-expanded={open}
              onClick={() => {
                setOpen((was) => !was);
              }}
            >
              {open
                ? 'Replier'
                : folded.length === 1
                  ? '1 autre créatrice'
                  : `${String(folded.length)} autres créatrices`}
              <Icon name="expand" />
            </button>
          )}
        </>
      )}
      {notice === null ? null : (
        // « Demander une séance » leaves with the answer: the keyboard waits on what it said.
        <p className="rl-note" role="status" tabIndex={-1} ref={focused}>
          {notice}
        </p>
      )}
      {changed === undefined ? null : (
        <DaysDialog
          creator={changed}
          onClose={() => {
            setChanging(null);
          }}
        />
      )}
      {asked === undefined || asked.next === null ? null : (
        <AskDialog
          creatorId={asked.creatorId}
          creatorName={asked.creatorName}
          today={dayOf(now, asked.timeZone)}
          known={{ category: 'feed_shoot', ...sessionAsked(asked.next.day, dayOf(now, asked.timeZone)) }}
          onClose={() => {
            setAsking(null);
          }}
          onAsked={(said) => {
            // Read before the dialog closes: the button it came from is gone by then, and the notice takes the focus.
            void readDaysAgain(client).then(() => {
              setAsking(null);
              setNotice(said);
            });
          }}
        />
      )}
    </section>
  );
}

/** The same line as a manager reads it under a release: the owner alone chooses the days. */
export function DaysLine({ creatorId }: { creatorId: CreatorId }): JSX.Element | null {
  const creator = useReleaseDays().data?.find((one) => one.creatorId === creatorId);
  if (creator === undefined || chosenDays(creator).length === 0) return null;
  return (
    <section
      className="nv-plate nv-plate--pad rl-days"
      aria-label={`Les jours de sortie de ${creator.creatorName}`}
    >
      <DaysRow creator={creator} alone />
    </section>
  );
}

export const useTint = (creatorId: CreatorId): number | null =>
  useCreators().data?.find((one) => one.id === creatorId)?.tint ?? null;

function NeverSet({
  creator,
  lit,
  onChoose,
}: {
  creator: ReleaseDays;
  lit: boolean;
  onChoose: () => void;
}): JSX.Element {
  return (
    <div className="rl-head">
      <Avatar kind="creator" name={creator.creatorName} size={44} tint={useTint(creator.creatorId)} />
      <div className="rl-head__words">
        <h2 className="nv-h2">{`Quels jours pour les sorties de ${creator.creatorName} ?`}</h2>
        <p>
          Impera les prépare d’avance depuis ses séances. Rien ne sort sans un oui, le tien ou celui du
          manager
        </p>
      </div>
      <div className="rl-acts">
        <button
          type="button"
          className={`nv-btn ${lit ? 'nv-btn--neon' : 'nv-btn--soft'}`}
          onClick={onChoose}
        >
          Choisir les jours
        </button>
      </div>
    </div>
  );
}

function DaysRow({
  creator,
  alone,
  onChange,
  onAsk,
}: {
  creator: ReleaseDays;
  alone: boolean;
  /** Absent: this reader changes nothing. */
  onChange?: () => void;
  onAsk?: () => void;
}): JSX.Element {
  const now = useNow();
  const { title, detail, missing } = lineOf(creator, now, alone);
  const chosen = chosenDays(creator).length > 0;
  const lacks = creator.next?.lacks ?? null;
  return (
    <div className="rl-day" data-listed={alone ? undefined : ''}>
      <Avatar kind="creator" name={creator.creatorName} size={36} tint={useTint(creator.creatorId)} />
      <div className="rl-day__words nv-num">
        <strong data-tone={missing ? 'warn' : undefined}>{title}</strong>
        <p>{detail}</p>
      </div>
      {lacks !== 'session' || onAsk === undefined ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--soft rl-day__ask"
          aria-label={alone ? undefined : `Demander une séance à ${creator.creatorName}`}
          onClick={onAsk}
        >
          Demander une séance
        </button>
      )}
      {lacks !== 'persona' || onChange === undefined ? null : (
        <Link
          to="/creatrices"
          search={creatorsSearch('persona', creator.creatorId)}
          className="nv-btn nv-btn--soft rl-day__ask"
        >
          Ouvrir sa fiche
        </Link>
      )}
      {onChange === undefined ? null : (
        <button
          type="button"
          className={`nv-btn ${lacks === 'session' || lacks === 'persona' ? 'nv-btn--plain' : 'nv-btn--soft'} rl-day__change`}
          aria-label={`${chosen ? 'Changer' : 'Choisir'} les jours de ${creator.creatorName}`}
          onClick={onChange}
        >
          <span>{chosen ? 'Changer' : 'Choisir les jours'}</span>
          {alone ? null : <Icon name="next" />}
        </button>
      )}
    </div>
  );
}
