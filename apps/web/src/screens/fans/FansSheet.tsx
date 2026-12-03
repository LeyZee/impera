import {
  FAN_LAPSED_DAYS_DEFAULT,
  type AgencyPeriod,
  type FanListFilter,
  type FanListItem,
  type FanListPage,
  type FanListSort,
} from '@impera/contracts';
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useDeferredValue, useEffect, useId, useState, type JSX } from 'react';

import { FANS_ERRORS, fansErrorKind, useFans } from './api';
import './fans.css';
import {
  EMPTY_LINES,
  FILTERS,
  PERIOD_LABELS,
  SORT_LABELS,
  STATE_WORDS,
  capsuleOf,
  countLine,
  filterLabel,
  lockWhy,
  paidLines,
  purchaseLine,
  scriptsLine,
  shownStates,
  verdictOf,
  waitOf,
  whoLine,
  type Capsule,
} from './model';

import { Reader } from '@/screens/tracking/Reader';
import { giveBack, takeOver } from '@/screens/tracking/api';
import '@/screens/tracking/tracking.css';
import { Select } from '@/shell/Select';
import { Panel } from '@/shell/layout';
import { Failure, Skeleton } from '@/shell/states';

const PERIODS: readonly AgencyPeriod[] = ['week', 'month', 'quarter'];
const SORTS: readonly FanListSort[] = ['waiting', 'last_message', 'paid', 'last_payment'];

/** How long « Annuler » stays after a cut (maquette du 27/11): long enough to see the mistake, short enough to forget. */
const UNDO_SECONDS = 8;

/** The cut just made, while it can be undone. */
interface Cut {
  readonly name: string;
  readonly conversationId: string;
  readonly left: number;
}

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
  const client = useQueryClient();
  const [filter, setFilter] = useState<FanListFilter>('all');
  const [sort, setSort] = useState<FanListSort>('waiting');
  const [period, setPeriod] = useState<AgencyPeriod>('month');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [cut, setCut] = useState<Cut | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const q = useDeferredValue(search);
  const fans = useFans({ creatorId, filter, sort, period, q });
  const now = useNow();
  const pages = fans.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);
  const first = pages[0];

  // « Annuler » counts down, then leaves.
  useEffect(() => {
    if (cut === null) return undefined;
    const timer = window.setTimeout(() => {
      setCut((current) =>
        current === null ? null : current.left <= 1 ? null : { ...current, left: current.left - 1 },
      );
    }, 1000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [cut]);

  const refresh = (): void => {
    void client.invalidateQueries({ queryKey: ['fans'] });
    void client.invalidateQueries({ queryKey: ['conversation', creatorId] });
  };

  // A cut shows at once on his line (« Toi depuis à l'instant »), before the list is read again.
  const showCut = (conversationId: string): void => {
    client.setQueriesData<InfiniteData<FanListPage, string | null>>({ queryKey: ['fans'] }, (data) =>
      data === undefined
        ? data
        : {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              items: page.items.map((one) =>
                one.conversationId === conversationId
                  ? {
                      ...one,
                      holder: 'human' as const,
                      holderName: 'Toi',
                      hold: { by: 'member' as const, since: new Date().toISOString(), away: false },
                    }
                  : one,
              ),
            })),
          },
    );
  };

  const switchAi = async (item: FanListItem, to: 'off' | 'on'): Promise<void> => {
    if (item.conversationId === null) return;
    setFailure(null);
    const name = nameOf(item);
    if (to === 'off') showCut(item.conversationId);
    const answer =
      to === 'off'
        ? await takeOver(creatorId, item.conversationId)
        : await giveBack(creatorId, item.conversationId);
    refresh();
    if (!answer.ok) {
      setFailure(answer.message);
      return;
    }
    setCut(to === 'off' ? { name, conversationId: item.conversationId, left: UNDO_SECONDS } : null);
  };

  const undo = async (): Promise<void> => {
    if (cut === null) return;
    const answer = await giveBack(creatorId, cut.conversationId);
    setCut(null);
    refresh();
    if (!answer.ok) setFailure(answer.message);
  };

  const reading = open !== null;
  const verdict = first === undefined ? null : verdictOf(first, now);

  const list = (
    <Panel className="fa-panel">
      {verdict === null ? null : (
        <div className={`fa-verdict fa-verdict--${verdict.tone}`} role="status">
          <span
            className={`nv-orb nv-tone--${verdict.tone === 'good' ? 'ok' : verdict.tone}`}
            aria-hidden="true"
          />
          <div>
            <p className="fa-verdict__text">{verdict.text}</p>
            {verdict.sub === null ? null : <p className="fa-verdict__sub">{verdict.sub}</p>}
          </div>
        </div>
      )}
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
                onSwitch={(to) => void switchAi(item, to)}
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
      {cut === null ? null : (
        <div className="nv-island nv-glass fa-island" role="status">
          <div className="nv-island__body">
            <p className="nv-island__title">Lyah coupée sur {cut.name}.</p>
            <p className="nv-island__text">Tu as la main : réponds-lui dans Reveal.</p>
          </div>
          <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={() => void undo()}>
            Annuler · {cut.left}&nbsp;s
          </button>
        </div>
      )}
    </div>
  );
}

const nameOf = (item: FanListItem): string =>
  item.displayName.trim() === '' ? 'Fan sans nom' : item.displayName;

function Line({
  item,
  now,
  open,
  onOpen,
  onSwitch,
}: {
  item: FanListItem;
  now: Date;
  open: boolean;
  onOpen: () => void;
  onSwitch: (to: 'off' | 'on') => void;
}): JSX.Element {
  const name = nameOf(item);
  const who = whoLine(item, now);
  const wait = waitOf(item, now);
  const { shown } = shownStates(item.states);
  const cells = (
    <>
      <span className="fa-fan">
        <span className="fa-name">
          <span className="fa-name__text">{name}</span>
          {shown.map((state) => (
            <span key={state} className={`nv-tag nv-tag--tint fa-tag fa-tag--${STATE_WORDS[state].tone}`}>
              {STATE_WORDS[state].label}
            </span>
          ))}
        </span>
        <span className={who.tone === null ? 'fa-who' : `fa-who fa-who--${who.tone}`}>{who.text}</span>
      </span>
      <span className={`fa-num fa-wait fa-wait--${wait.tone}`}>{wait.text}</span>
      <span
        className={
          item.paidEver.eurMinor === 0 && item.paidEver.usdMinor === 0
            ? 'fa-num fa-spent fa-zero'
            : 'fa-num fa-spent'
        }
      >
        {paidLines(item.paidEver).join(' · ')}
      </span>
      <span className="fa-num fa-last">{purchaseLine(item.lastPurchase, now)}</span>
      <span className="fa-num fa-scripts">{scriptsLine(item.scripts)}</span>
    </>
  );
  return (
    <li className={open ? 'fa-line is-open' : 'fa-line'}>
      {item.conversationId === null ? (
        <div className="fa-row">{cells}</div>
      ) : (
        <button
          type="button"
          className="fa-row fa-row--open"
          aria-label={`${name} : ouvrir sa conversation`}
          aria-current={open ? 'true' : undefined}
          onClick={onOpen}
        >
          {cells}
        </button>
      )}
      <AiCapsule capsule={capsuleOf(item)} name={name} why={lockWhy(item)} onSwitch={onSwitch} />
    </li>
  );
}

/**
 * The capsule (maquette du 27/11): green while the agent answers him, quiet until the line is hovered or focused; a
 * click cuts it (« Annuler » follows) or gives him back. Locked when the code cut it: the server keeps that rule, the
 * lock only says it.
 */
function AiCapsule({
  capsule,
  name,
  why,
  onSwitch,
}: {
  capsule: Capsule;
  name: string;
  why: string;
  onSwitch: (to: 'off' | 'on') => void;
}): JSX.Element {
  const tip = useId();
  const [busy, setBusy] = useState(false);
  if (capsule === 'none') return <span className="fa-cap" aria-hidden="true" />;
  if (capsule === 'locked') {
    return (
      <span className="fa-cap">
        <span
          className="fa-lock"
          tabIndex={0}
          role="img"
          aria-label={`Lyah coupée par le code pour ${name}`}
          aria-describedby={tip}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          <span className="nv-tip nv-glass" role="tooltip" id={tip}>
            {why}
          </span>
        </span>
      </span>
    );
  }
  const on = capsule === 'on';
  return (
    <span className="fa-cap">
      <input
        type="checkbox"
        role="switch"
        className="nv-switch fa-switch"
        checked={on}
        disabled={busy}
        aria-label={on ? `Lyah répond à ${name} : la couper` : `Lyah ne répond pas à ${name} : la lui rendre`}
        onChange={() => {
          setBusy(true);
          onSwitch(on ? 'off' : 'on');
          window.setTimeout(() => {
            setBusy(false);
          }, 600);
        }}
      />
    </span>
  );
}

/** The clock the waits read, ticking every minute. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 60_000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  return now;
}
