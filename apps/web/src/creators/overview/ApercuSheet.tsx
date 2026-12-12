import type { CreatorSummary } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { useCreatorProgress } from '../progress/api';
import { usePreparedScripts } from '../scripts/prepared/api';
import { creatorsSearch, type CreatorSheet } from '../search';

import { useCreatorsOverview } from './api';
import { hasActivePersonaOf, salesOf } from './model';
import { apercuLyahRows, apercuTodos, apercuWeek, type ApercuTodo } from './sheet-model';
import './apercu.css';
import '@/screens/dashboard/dashboard.css';

import { agentStateOf, withPersona } from '@/agent/state';
import { initialOf } from '@/lib/utils';
import { clockAt, dayOf, mondayOf, readerZone } from '@/scheduling/time';
import { todosAcrossQuery } from '@/screens/tracking/api';
import { useAiOutage } from '@/screens/tracking/outage';
import { CreatorSetupBlock } from '@/setup/SetupBlocks';
import { useCreatorSetups } from '@/setup/api';
import { Icon } from '@/shell/Icon';

/**
 * Aperçu, the first tab of her sheet (« ok maquette fiche », Charles, 12/12; avis favorable Design): how she is in five
 * seconds, every card leading to the tab where it is settled. What waits on her (gone when nothing does), Lyah for
 * her, her fortnight, who is on shift on her, her week, and her « Mise en route » folded at the bottom, the owner's.
 * Nothing new is read: her card of the list, « À traiter », her scripts and her week, as the other screens read them.
 */
export function ApercuSheet({
  creator,
  isOwner,
}: {
  creator: CreatorSummary;
  isOwner: boolean;
}): JSX.Element {
  const overview = useCreatorsOverview();
  const queue = useQuery(todosAcrossQuery);
  const scripts = usePreparedScripts(creator.id);
  const setups = useCreatorSetups(isOwner);
  const aiOutage = useAiOutage();
  const card = overview.data?.find((one) => one.creatorId === creator.id);
  const count = queue.data?.creators.find((one) => one.creatorId === creator.id);
  const readyToCopy = (scripts.data ?? []).filter((one) => one.state === 'ready_to_copy').length;
  const today = dayOf(new Date(), creator.timezone);
  const todos = apercuTodos({ card, count, readyToCopy, today });
  const setup = setups.data?.find((one) => one.creatorId === creator.id);
  const lyah =
    card === undefined
      ? null
      : agentStateOf(
          { ...withPersona(card, hasActivePersonaOf(setup)), aiOutage },
          creator.timezone,
          new Date(),
        );
  const lyahStopped = lyah !== null && lyah.kind !== 'on' && lyah.kind !== 'out';
  return (
    <section className="ap-page" aria-label={`Aperçu de ${creator.displayName}`}>
      <div className="ap-grid" data-calm={todos.length === 0 || undefined}>
        {todos.length === 0 ? null : <TodoCard creator={creator} todos={todos} />}
        <article className="nv-plate ap-card ap-card--lyah" aria-labelledby="ap-lyah">
          <h2 id="ap-lyah" className="nv-eyebrow">
            Lyah pour elle
          </h2>
          {card === undefined ? (
            <p className="ap-card__quiet">{overview.isError ? 'Son état ne se charge pas.' : '…'}</p>
          ) : (
            <dl className="ap-rows">
              {apercuLyahRows(card, hasActivePersonaOf(setup) ?? card.hasActivePersona).map((row) => (
                <div key={row.key} className="ap-rows__row">
                  <dt>{row.label}</dt>
                  <dd>
                    {row.tone === null ? null : (
                      <span className={`nv-dot nv-tone--${row.tone}`} aria-hidden="true" />
                    )}
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <GoLink creator={creator} sheet="hours">
            Voir ses réglages de Lyah
          </GoLink>
        </article>
        {card === undefined || card.onShift === null ? null : (
          <article className="nv-plate ap-card ap-card--sales" aria-labelledby="ap-sales">
            <h2 id="ap-sales" className="nv-eyebrow">
              Sa quinzaine
            </h2>
            <Fortnight sales={card.sales} />
            <GoLink creator={creator} sheet="fans">
              Voir ses fans
            </GoLink>
          </article>
        )}
        {card?.onShift == null ? null : (
          <article className="nv-plate ap-card ap-card--shift" aria-labelledby="ap-shift">
            <h2 id="ap-shift" className="nv-eyebrow">
              En poste sur elle
            </h2>
            {card.onShift.length === 0 ? (
              <>
                <p className="ap-card__lead">Personne en ce moment.</p>
                <p className="ap-card__note">
                  {lyahStopped || lyah === null
                    ? 'Lyah ne répond pas en ce moment : personne ne répond à ses fans d’ici le prochain shift.'
                    : 'Lyah répond à ses fans en attendant.'}
                </p>
              </>
            ) : (
              <ul className="ap-shift">
                {card.onShift.map((one) => (
                  <li key={one.memberId} className="ap-shift__one">
                    <span className="nv-avatar nv-avatar--sm" aria-hidden="true">
                      {initialOf(one.name)}
                    </span>
                    <span className="ap-shift__name">{one.name}</span>
                    <span className="ap-shift__until nv-num">
                      jusqu’à {clockAt(one.endsAt, readerZone())}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        )}
        <WeekCard creator={creator} today={today} />
      </div>
      {isOwner ? <CreatorSetupBlock creatorId={creator.id} /> : null}
    </section>
  );
}

/** « À traiter »: the Dashboard's row, a dot that says how pressing, the whole line opens where it is settled. */
function TodoCard({
  creator,
  todos,
}: {
  creator: CreatorSummary;
  todos: readonly ApercuTodo[];
}): JSX.Element {
  return (
    <section className="nv-plate db-todo ap-card--todo" aria-labelledby="ap-todo">
      <header className="db-todo__head">
        <h2 id="ap-todo" className="nv-h3">
          À traiter
        </h2>
        <span className="db-todo__count nv-num" aria-label={`${String(todos.length)} à traiter`}>
          {todos.length}
        </span>
      </header>
      <ul className="db-todo__list">
        {todos.map((todo) => (
          <li key={todo.key} className="db-todo__item" data-tone={todo.tone}>
            <TodoLine creator={creator} todo={todo} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function TodoLine({ creator, todo }: { creator: CreatorSummary; todo: ApercuTodo }): JSX.Element {
  const body = (
    <>
      <span className="db-todo__dot" aria-hidden="true" />
      <span className="db-todo__body">
        <span className="db-todo__text nv-num">{todo.title}</span>
        {todo.detail === null ? null : <span className="db-todo__detail">{todo.detail}</span>}
      </span>
    </>
  );
  if (todo.sheet === null)
    return (
      <div className="db-todo__row">
        {body}
        <span className="db-todo__where">{todo.where}</span>
      </div>
    );
  return (
    <Link
      to="/creatrices"
      search={creatorsSearch(todo.sheet, creator.id)}
      className="db-todo__row db-todo__row--link"
    >
      {body}
      <span className="db-todo__where">{todo.where}</span>
      <Icon name="next" className="db-todo__go" />
    </Link>
  );
}

/** Her fortnight's revenue, its sales and refunds; no curve: the server reads only the total (écart accepté, Design). */
function Fortnight({ sales }: { sales: NonNullable<Parameters<typeof salesOf>[0]> | null }): JSX.Element {
  const figure = salesOf(sales);
  return (
    <>
      <p className="ap-figure nv-num">{figure.value}</p>
      <p className="ap-card__note">
        {sales === null
          ? figure.note
          : `${String(sales.sales)} vente${sales.sales > 1 ? 's' : ''}${
              sales.refunds > 0
                ? `, ${String(sales.refunds)} remboursement${sales.refunds > 1 ? 's' : ''}`
                : ''
            } · ${figure.note}`}
      </p>
    </>
  );
}

/** Her week, a box a day: ink and a tick when done, amber when missed, today ringed, to come an outline. */
function WeekCard({ creator, today }: { creator: CreatorSummary; today: string }): JSX.Element {
  const progress = useCreatorProgress(creator.id, mondayOf(today));
  const week = progress.data === undefined ? null : apercuWeek(progress.data);
  return (
    <article className="nv-plate ap-card ap-card--week" aria-labelledby="ap-week">
      <h2 id="ap-week" className="nv-eyebrow">
        Sa semaine
      </h2>
      {week === null ? (
        <p className="ap-card__quiet">{progress.isError ? 'Sa semaine ne se charge pas.' : '…'}</p>
      ) : (
        <>
          <p className="ap-card__lead">{week.title}</p>
          <ol className="ap-days" aria-label="Ses sept jours">
            {week.days.map((day) => (
              <li
                key={day.day}
                className="ap-day"
                data-state={day.state}
                data-today={day.today || undefined}
                aria-label={day.words}
              >
                <span className="ap-day__letter" aria-hidden="true">
                  {day.letter}
                </span>
                <span className="ap-day__box" aria-hidden="true">
                  {day.state === 'done' ? <Icon name="done" /> : null}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
      <GoLink creator={creator} sheet="agenda">
        Ouvrir Semaine
      </GoLink>
    </article>
  );
}

/** The way from a card to the tab where it is settled: the plain small button and its chevron, as everywhere. */
function GoLink({
  creator,
  sheet,
  children,
}: {
  creator: CreatorSummary;
  sheet: CreatorSheet;
  children: string;
}): JSX.Element {
  return (
    <Link
      to="/creatrices"
      search={creatorsSearch(sheet, creator.id)}
      className="nv-btn nv-btn--plain nv-btn--sm ap-card__go"
    >
      {children}
      <Icon name="next" />
    </Link>
  );
}
