import {
  FAN_LAPSED_DAYS_DEFAULT,
  type AgencyPeriod,
  type FanListFilter,
  type FanListSort,
} from '@impera/contracts';
import { useDeferredValue, useId, useState, type JSX } from 'react';

import { FANS_ERRORS, fansErrorKind, useFans } from './api';
import './fans.css';
import { EMPTY_LINES, FILTERS, PERIOD_LABELS, SORT_LABELS, countLine, filterLabel, verdictOf } from './model';
import { CutIslands, Line, Verdict, useAiSwitch, useNow } from './parts';

import { Reader } from '@/screens/tracking/Reader';
import '@/screens/tracking/tracking.css';
import { Select } from '@/shell/Select';
import { Panel } from '@/shell/layout';
import { Failure, Skeleton } from '@/shell/states';

const PERIODS: readonly AgencyPeriod[] = ['week', 'month', 'quarter'];
const SORTS: readonly FanListSort[] = ['waiting', 'last_message', 'paid', 'last_payment'];

/**
 * Créatrices › <elle> › Fans (écran des fans, maquette validée le 27/11): every fan of hers, one line each, who answers
 * him, since when he waits, what he spent, his last purchase and the scripts he bought, and the capsule that cuts the
 * agent off or gives him back to it. A line opens his whole conversation beside the list (below it on a phone), read
 * only: one answers in Reveal. For the owner and an active manager of her list, as the server serves it (ADR 0124).
 */
export function FansSheet({
  creatorId,
  creatorName,
}: {
  creatorId: string;
  creatorName: string;
}): JSX.Element {
  const id = useId();
  const [filter, setFilter] = useState<FanListFilter>('all');
  const [sort, setSort] = useState<FanListSort>('waiting');
  const [period, setPeriod] = useState<AgencyPeriod>('month');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const { cuts, failure, switchAi, undo } = useAiSwitch();
  const q = useDeferredValue(search);
  const fans = useFans({ creatorId, filter, sort, period, q });
  const now = useNow();
  const pages = fans.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);
  const first = pages[0];

  const reading = open !== null;
  const verdict = first === undefined ? null : verdictOf(first, now);

  const list = (
    <Panel className="fa-panel">
      {verdict === null ? null : <Verdict verdict={verdict} />}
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
      <div className="fa-chips" role="group" aria-label="Filtres">
        {FILTERS.map((one) => {
          const count =
            first === undefined
              ? null
              : one === 'unanswered'
                ? first.counts.unanswered
                : one === 'no_ai'
                  ? first.counts.noAi
                  : null;
          return (
            <button
              key={one}
              type="button"
              className="nv-chip"
              aria-pressed={filter === one}
              onClick={() => {
                setFilter(one);
              }}
            >
              {filterLabel(one, FAN_LAPSED_DAYS_DEFAULT)}
              {count === null || count === 0 ? null : <span className="fa-chip-count"> {count}</span>}
            </button>
          );
        })}
      </div>
      <div className="fa-bar">
        <p className="fa-count" aria-live="polite">
          {first === undefined ? ' ' : countLine(first.total)}
        </p>
        <label className="sr-only" htmlFor={`${id}-period`}>
          Période des gros fans
        </label>
        <Select<AgencyPeriod>
          id={`${id}-period`}
          className="fa-select"
          value={period}
          options={PERIODS.map((one) => ({ value: one, label: PERIOD_LABELS[one] ?? one }))}
          onChange={setPeriod}
        />
        <label className="sr-only" htmlFor={`${id}-sort`}>
          Trier par
        </label>
        <Select<FanListSort>
          id={`${id}-sort`}
          className="fa-select"
          value={filter === 'big_payers' ? 'paid' : sort}
          disabled={filter === 'big_payers'}
          options={SORTS.map((one) => ({ value: one, label: SORT_LABELS[one] }))}
          onChange={setSort}
        />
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
          <div className="fa-head" aria-hidden="true">
            <span>Fan</span>
            <span className="fa-num">Attend</span>
            <span className="fa-num">Dépensé</span>
            <span className="fa-num">Dernier achat</span>
            <span className="fa-num">Scripts achetés</span>
            <span className="fa-cap-head">Lyah</span>
          </div>
          <ul className="nv-list fa-list" aria-label="Fans" aria-busy={fans.isPlaceholderData}>
            {items.map((item) => (
              <Line
                key={item.fanId}
                item={item}
                now={now}
                open={item.conversationId !== null && item.conversationId === open}
                onOpen={() => {
                  setOpen(item.conversationId);
                }}
                onSwitch={(to) => void switchAi(creatorId, item, to)}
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
      <p className="fa-note">
        On ne répond pas d’ici : la conversation se lit ici, la réponse s’écrit dans Reveal.
      </p>
    </Panel>
  );

  return (
    <div className={reading ? 'fa-sheet fa-sheet--reading' : 'fa-sheet'}>
      {reading ? (
        <div className="tr-layout tr-is-reading fa-layout">
          <div className="tr-side fa-side">{list}</div>
          <Reader
            key={open}
            creatorId={creatorId}
            conversationId={open}
            canDecide
            backLabel={`Tous les fans de ${creatorName}`}
            onClose={() => {
              setOpen(null);
            }}
          />
        </div>
      ) : (
        list
      )}
      <CutIslands cuts={cuts} onUndo={(conversationId) => void undo(conversationId)} />
    </div>
  );
}
