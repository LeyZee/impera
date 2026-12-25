import {
  FAN_LAPSED_DAYS_DEFAULT,
  type AgencyPeriod,
  type FanListFilter,
  type FanListSort,
} from '@impera/contracts';
import { useDeferredValue, useId, useState, type JSX } from 'react';

import { FANS_ERRORS, fansErrorKind, useFans } from './api';
import './answer-page.css';
import './fans.css';
import {
  EMPTY_LINES,
  PERIOD_LABELS,
  SORT_LABELS,
  boughtWords,
  byUrgency,
  capsuleOf,
  filterLabel,
  lockWhy,
} from './model';
import { AiCapsule, CutIslands, Line, nameOf, useAiSwitch, useNow } from './parts';

import { Segment } from '@/creators/persona/fields';
import { Reader } from '@/screens/tracking/Reader';
import '@/screens/tracking/tracking.css';
import { Select } from '@/shell/Select';
import { Panel } from '@/shell/layout';
import { Failure, Skeleton } from '@/shell/states';
import { useBesideList } from '@/shell/useBesideList';

const PERIODS: readonly AgencyPeriod[] = ['week', 'month', 'quarter'];
const SORTS: readonly FanListSort[] = ['waiting', 'last_message', 'paid', 'last_payment'];

/** The filters in sight, in one word; the others behind « Autres filtres ». */
const FIRST_FILTERS = [
  ['all', 'Tous'],
  ['unanswered', 'Attendent'],
  ['payers', 'Payeurs'],
] as const satisfies readonly (readonly [FanListFilter, string])[];
const OTHER_FILTERS: readonly FanListFilter[] = ['lapsed', 'no_ai', 'big_payers', 'never_paid', 'age_check'];

/**
 * Créatrices › <elle> › Fans (« ok maquette », 23/12): every fan of hers, one line each, who answers him, what he spent
 * and since when he waits, and one of them open beside the list with his whole conversation, read only (one answers in
 * Reveal), his purchases and the switch that cuts Lyah off or gives him back to her. On a phone, the list, then the
 * fan. For the owner and an active manager of her list, as the server serves it (ADR 0124).
 */
export function FansSheet({
  creatorId,
  creatorName,
  isOwner = false,
}: {
  creatorId: string;
  creatorName: string;
  isOwner?: boolean;
}): JSX.Element {
  const id = useId();
  const [filter, setFilter] = useState<FanListFilter>('all');
  const [sort, setSort] = useState<FanListSort>('waiting');
  const [period, setPeriod] = useState<AgencyPeriod>('month');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const { cuts, failure, switchAi, undo } = useAiSwitch();
  const now = useNow();
  const q = useDeferredValue(search);
  const fans = useFans({ creatorId, filter, sort, period, q });
  const pages = fans.data?.pages ?? [];
  const read = pages.flatMap((page) => page.items);
  // Who waits first: among them, those nobody will answer before the others.
  const items = sort === 'waiting' && filter !== 'big_payers' ? byUrgency(read, now) : read;
  const first = pages[0];
  /** The filters whose fans are counted beside their name. */
  const counted = (one: FanListFilter): number =>
    one === 'no_ai' ? (first?.counts.noAi ?? 0) : one === 'age_check' ? (first?.counts.ageCheck ?? 0) : 0;

  // Beside the list, the first of them is open already: never an empty pane to fill by hand.
  const beside = useBesideList();
  const shown =
    open ?? (beside ? (items.find((item) => item.conversationId !== null)?.conversationId ?? null) : null);
  const fan = items.find((item) => item.conversationId === shown);

  const list = (
    <Panel className="fa-panel ans-list">
      <div className="fa-tools">
        <label className="fa-search">
          <span className="sr-only">Chercher un fan par son pseudo</span>
          <input
            type="search"
            className="nv-field__control"
            placeholder="Chercher un fan"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
        </label>
      </div>
      <Segment<FanListFilter>
        label="Quels fans"
        value={filter}
        options={FIRST_FILTERS.map(([value, label]) => ({ value, label }))}
        onChange={setFilter}
      />
      <div className="fa-bar">
        <label className="sr-only" htmlFor={`${id}-more`}>
          Autres filtres
        </label>
        <Select<FanListFilter>
          id={`${id}-more`}
          className="fa-select"
          value={OTHER_FILTERS.includes(filter) ? filter : 'all'}
          options={[
            { value: 'all', label: 'Autres filtres' },
            ...OTHER_FILTERS.map((one) => ({
              value: one,
              label:
                counted(one) > 0
                  ? `${filterLabel(one, FAN_LAPSED_DAYS_DEFAULT)}\u00a0${String(counted(one))}`
                  : filterLabel(one, FAN_LAPSED_DAYS_DEFAULT),
            })),
          ]}
          onChange={setFilter}
        />
        {/* The biggest payers are those of a period, already in their order. */}
        {filter === 'big_payers' ? (
          <>
            <label className="sr-only" htmlFor={`${id}-period`}>
              Période des gros payeurs
            </label>
            <Select<AgencyPeriod>
              id={`${id}-period`}
              className="fa-select"
              value={period}
              options={PERIODS.map((one) => ({ value: one, label: PERIOD_LABELS[one] ?? one }))}
              onChange={setPeriod}
            />
          </>
        ) : (
          <>
            <label className="sr-only" htmlFor={`${id}-sort`}>
              Trier par
            </label>
            <Select<FanListSort>
              id={`${id}-sort`}
              className="fa-select"
              value={sort}
              options={SORTS.map((one) => ({ value: one, label: SORT_LABELS[one] }))}
              onChange={setSort}
            />
          </>
        )}
      </div>
      {failure === null ? null : (
        <p className="fa-failure" role="alert">
          {failure}
        </p>
      )}

      {fans.isError && items.length === 0 ? (
        fansErrorKind(fans.error) === 'unavailable' ? (
          <Failure
            inline
            onRetry={() => {
              void fans.refetch();
            }}
          />
        ) : (
          <p className="fa-empty" role="alert">
            {FANS_ERRORS[fansErrorKind(fans.error)]}
          </p>
        )
      ) : fans.isPending ? (
        <Skeleton className="fa-skeleton">
          {[0, 1, 2].map((row) => (
            <i key={row} className="nv-skeleton__bar fa-skeleton__row" />
          ))}
        </Skeleton>
      ) : items.length === 0 ? (
        <p className="fa-empty">{q.trim() === '' ? EMPTY_LINES[filter] : 'Aucun fan ne porte ce pseudo.'}</p>
      ) : (
        <>
          <ul className="nv-list ans-rows fa-list" aria-label="Fans" aria-busy={fans.isPlaceholderData}>
            {items.map((item) => (
              <Line
                key={item.fanId}
                item={item}
                now={now}
                open={item.conversationId !== null && item.conversationId === shown}
                onOpen={() => {
                  setOpen(item.conversationId);
                }}
              />
            ))}
          </ul>
          {fans.hasNextPage ? (
            <div className="fa-more">
              <button
                type="button"
                className="nv-btn nv-btn--soft nv-btn--sm"
                disabled={fans.isFetchingNextPage}
                aria-busy={fans.isFetchingNextPage}
                onClick={() => {
                  void fans.fetchNextPage();
                }}
              >
                {fans.isFetchingNextPage ? 'Lecture…' : 'Voir la suite'}
              </button>
            </div>
          ) : null}
        </>
      )}
    </Panel>
  );

  return (
    <div className={open === null ? 'fa-sheet' : 'fa-sheet tr-is-reading'}>
      <div className="tr-layout ans-layout">
        <div className="tr-side fa-side">{list}</div>
        {shown === null ? null : (
          <Reader
            key={shown}
            creatorId={creatorId}
            conversationId={shown}
            canDecide
            isOwner={isOwner}
            backLabel={`Tous les fans de ${creatorName}`}
            creatorLink={fan === undefined ? undefined : boughtWords(fan, now)}
            aiSwitch={
              fan === undefined ? undefined : (
                <span className="ans-ai">
                  Lyah
                  <AiCapsule
                    capsule={capsuleOf(fan)}
                    name={nameOf(fan)}
                    why={lockWhy(fan)}
                    onSwitch={(to) => void switchAi(creatorId, fan, to)}
                  />
                </span>
              )
            }
            onClose={() => {
              setOpen(null);
            }}
          />
        )}
      </div>
      <CutIslands cuts={cuts} onUndo={(conversationId) => void undo(conversationId)} />
    </div>
  );
}
