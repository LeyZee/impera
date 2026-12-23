import type { AlertTriggerItem, CreatorSummary } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useId, useRef, useState, type JSX, type ReactNode } from 'react';

import { Reader } from '../Reader';
import { AGENCY_SUIVI, suiviEyebrow } from '../SuiviNav';
import '../tracking.css';

import {
  HISTORY_ERRORS,
  historyErrorKind,
  markAllSeen,
  markSeen,
  useHistory,
  useRefreshHistory,
  type HistoryErrorKind,
} from './api';
import './history.css';
import {
  alertChoices,
  alertsOf,
  ownedAlerts,
  type KnownAlert,
  choiceOf,
  markAllTargets,
  markedLine,
  mergeTriggers,
  whenLine,
  type AlertChoice,
} from './model';

import { useCreators } from '@/creators/api';
import { frenchSpaces } from '@/lib/utils';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { useAlerts } from '@/settings/alerts/api';
import { Icon } from '@/shell/Icon';
import { Select } from '@/shell/Select';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';
import { Empty, Failure } from '@/shell/states';
import { useBesideList } from '@/shell/useBesideList';

/** The conversation a line opened, with its creator: the reader needs both, and the list may change under it. */
interface Opened {
  readonly conversationId: string;
  readonly creatorId: string;
}

/**
 * Messages › Alertes (P4-01, « ok maquette » du 23/12): every alert of her creators that rang, those nobody read first,
 * the seen ones behind one line. An alert opens beside the list in plain words, with its two gestures: open the
 * conversation, or say it was seen. « Vu » is the agency's, one for the whole team.
 */
export function AlertHistoryPage({
  selected,
  onSelect,
  canDecide,
  isOwner,
  nav,
  section = AGENCY_SUIVI,
}: {
  /** The conversation open in the reader (`/suivi/alertes?conversation=<id>`). */
  selected: string | null;
  onSelect: (conversationId: string | null) => void;
  canDecide: boolean;
  /** The owner names her alerts from Réglages › Alertes too, before they have rung under a filter. */
  isOwner: boolean;
  /** Suivi's sub-views. */
  nav: ReactNode;
  /** The section's name: « À répondre » for the agency. */
  section?: string;
}): JSX.Element {
  const creatorsQuery = useCreators();
  const creators = creatorsQuery.data ?? [];
  const [creator, setCreator] = useState<string | null>(null);
  const [alert, setAlert] = useState<AlertChoice | null>(null);
  const [pages, setPages] = useState(1);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const scope = creator === null ? creators.map((one) => one.id) : [creator];
  const history = useHistory(scope, { alert }, pages);
  const merged = mergeTriggers(history.lists.filter((list) => scope.includes(list.creatorId)));
  const beside = useBesideList();
  const refresh = useRefreshHistory();
  const [marking, setMarking] = useState<ReadonlySet<string>>(new Set());
  const [said, setSaid] = useState<Said | null>(null);

  const open =
    selected === null
      ? null
      : opened?.conversationId === selected
        ? opened.creatorId
        : (merged.items.find((item) => item.conversationId === selected)?.creatorId ??
          (creators.length === 1 ? (creators[0]?.id ?? null) : null));

  // Beside the list, the first nobody read is open already: never an empty pane to fill by hand.
  const shown =
    merged.items.find((item) => item.id === picked) ??
    (beside ? (merged.items.find((item) => item.seenAt === null) ?? merged.items[0]) : undefined) ??
    null;
  const isReading = selected !== null || picked !== null;
  const isFiltered = creator !== null || alert !== null;
  const nothingRang =
    creatorsQuery.isSuccess &&
    !isFiltered &&
    !history.pending &&
    history.error === null &&
    merged.items.length === 0;

  const filtersChange = (change: () => void): void => {
    change();
    setPages(1);
    setPicked(null);
  };

  const seeOne = async (item: AlertTriggerItem): Promise<void> => {
    setMarking((before) => new Set([...before, item.id]));
    setSaid(null);
    try {
      await markSeen(item.creatorId, item.id);
      // Back to the list, on the next one nobody read.
      setPicked(null);
    } catch (failure) {
      setSaid({ text: HISTORY_ERRORS[historyErrorKind(failure)], failed: true });
    }
    await refresh();
    setMarking((before) => new Set([...before].filter((one) => one !== item.id)));
  };

  return (
    <Page className={isReading ? 'hi-page tr-is-reading' : 'hi-page'}>
      <PageHeader
        eyebrow={suiviEyebrow(creators.length === 1 ? creators[0]?.displayName : undefined, section)}
        title={screenLabel('/suivi/alertes')}
        tabs={nav}
      />
      {creatorsQuery.isError ? (
        <Failure
          onRetry={() => {
            void creatorsQuery.refetch();
          }}
        />
      ) : creatorsQuery.isPending ? (
        <Skeleton />
      ) : creators.length === 0 ? (
        <Empty plate icon={<Icon name="notifications" size={20} />} title="Aucune créatrice pour l’instant.">
          Ses alertes arrivent ici dès qu’une créatrice t’est confiée.
        </Empty>
      ) : nothingRang && selected === null ? (
        // Réglages is the owner's: a manager or an operator is not sent there (MAN-02).
        isOwner ? (
          <Empty
            plate
            icon={<Icon name="notifications" size={20} />}
            title="Aucune alerte n’a encore sonné."
            action={
              <Link to="/reglages/alertes" className="nv-btn nv-btn--soft nv-btn--sm">
                Choisir qui prévenir
              </Link>
            }
          />
        ) : (
          <Empty plate icon={<Icon name="notifications" size={20} />} title="Aucune alerte n’a encore sonné.">
            Un fan qui parle d’arrêter, qui doute ou qui demande un service apparaît ici.
          </Empty>
        )
      ) : (
        <div className={selected === null ? 'tr-layout hi-layout' : 'tr-layout hi-layout hi-layout--reader'}>
          <div className="tr-side">
            <History
              creators={creators}
              creator={creator}
              alert={alert}
              isOwner={isOwner}
              items={merged.items}
              hasMore={merged.hasMore}
              pending={history.pending}
              stale={history.stale}
              error={history.error === null ? null : historyErrorKind(history.error)}
              shownId={selected === null ? (shown?.id ?? null) : picked}
              said={said}
              onSaid={setSaid}
              onRetry={history.refetch}
              onCreator={(next) => {
                filtersChange(() => {
                  setCreator(next);
                });
              }}
              onAlert={(next) => {
                filtersChange(() => {
                  setAlert(next);
                });
              }}
              onMore={() => {
                setPages((before) => before + 1);
              }}
              onPick={(item) => {
                setPicked(item.id);
                setSaid(null);
                if (selected !== null) onSelect(null);
              }}
            />
          </div>
          {selected !== null ? (
            open === null ? (
              <section className="nv-plate tr-reader" aria-label="Conversation">
                <Empty title="Cette conversation n’est pas dans la liste." />
              </section>
            ) : (
              <Reader
                key={selected}
                creatorId={open}
                conversationId={selected}
                canDecide={canDecide}
                onClose={() => {
                  onSelect(null);
                }}
                backLabel="Toutes les alertes"
              />
            )
          ) : shown === null ? null : (
            <Detail
              item={shown}
              creatorName={creators.find((one) => one.id === shown.creatorId)?.displayName}
              marking={marking.has(shown.id)}
              failure={said?.failed === true ? said.text : null}
              onBack={() => {
                setPicked(null);
              }}
              onOpen={() => {
                setPicked(shown.id);
                setOpened({ conversationId: shown.conversationId, creatorId: shown.creatorId });
                onSelect(shown.conversationId);
              }}
              onSeen={() => {
                void seeOne(shown);
              }}
            />
          )}
        </div>
      )}
    </Page>
  );
}

interface Said {
  readonly text: string;
  readonly failed: boolean;
}

const fanOf = (item: AlertTriggerItem): string =>
  item.fanDisplayName.trim() === '' ? 'Fan sans nom' : item.fanDisplayName;

/** A fan in danger or perhaps a minor: the only alerts that say « Urgent ». */
const isUrgent = (item: AlertTriggerItem): boolean => item.safety === 'minor' || item.safety === 'care';

function History({
  creators,
  creator,
  alert,
  isOwner,
  items,
  hasMore,
  pending,
  stale,
  error,
  shownId,
  said,
  onSaid,
  onRetry,
  onCreator,
  onAlert,
  onMore,
  onPick,
}: {
  creators: readonly CreatorSummary[];
  creator: string | null;
  alert: AlertChoice | null;
  isOwner: boolean;
  items: readonly AlertTriggerItem[];
  hasMore: boolean;
  pending: boolean;
  /** The lines shown are those of the previous filter or depth, while the new read comes. */
  stale: boolean;
  error: HistoryErrorKind | null;
  /** The alert read beside the list. */
  shownId: string | null;
  said: Said | null;
  onSaid: (said: Said | null) => void;
  onRetry: () => void;
  onCreator: (creatorId: string | null) => void;
  onAlert: (alert: AlertChoice | null) => void;
  onMore: () => void;
  onPick: (item: AlertTriggerItem) => void;
}): JSX.Element {
  const id = useId();
  const now = useNow();
  const zone = readerZone();
  const refresh = useRefreshHistory();
  const owned = useAlerts({ enabled: isOwner });
  // Her alerts named once read, so that the filter still offers them when it narrows the list to one.
  const named = useRef(new Map<string, KnownAlert>());
  for (const one of [...ownedAlerts(owned.data?.custom ?? []), ...alertsOf(items)])
    named.current.set(`${one.groupId} ${one.creatorId}`, one);
  const choices = alertChoices([...named.current.values()], creator, alert);
  const [markingAll, setMarkingAll] = useState(false);
  const [showsSeen, setShowsSeen] = useState(false);
  const names = new Map(creators.map((one) => [one.id, one.displayName]));
  const several = creators.length > 1;
  const unseen = items.filter((item) => item.seenAt === null);
  const seen = items.filter((item) => item.seenAt !== null);
  // With nothing to read, the seen ones are the list; the one open beside is never behind the fold.
  const seenOpen = showsSeen || unseen.length === 0 || seen.some((item) => item.id === shownId);

  const seeAll = async (): Promise<void> => {
    setMarkingAll(true);
    onSaid(null);
    const targets = markAllTargets(items);
    const answers = await Promise.allSettled(
      targets.map((target) => markAllSeen({ ...target, ...(alert === null ? {} : { alert }) })),
    );
    await refresh();
    setMarkingAll(false);
    const failure = answers.find((answer) => answer.status === 'rejected');
    onSaid(
      failure === undefined
        ? {
            text: markedLine(
              answers.reduce(
                (total, answer) => total + (answer.status === 'fulfilled' ? answer.value : 0),
                0,
              ),
            ),
            failed: false,
          }
        : { text: HISTORY_ERRORS[historyErrorKind(failure.reason)], failed: true },
    );
  };

  const line = (item: AlertTriggerItem): JSX.Element => (
    <Line
      key={item.id}
      item={item}
      creatorName={several ? names.get(item.creatorId) : undefined}
      when={whenLine(item.at, now, zone).replace('aujourd’hui à ', '')}
      isOpen={item.id === shownId}
      onPick={() => {
        onPick(item);
      }}
    />
  );

  return (
    <Panel className="tr-panel hi-panel">
      <div className="hi-filters" role="group" aria-label="Filtres">
        <label className="sr-only" htmlFor={`${id}-alert`}>
          Alerte
        </label>
        <Select<string>
          id={`${id}-alert`}
          className="hi-select"
          listWidth="options"
          value={alert ?? ''}
          options={[{ value: '', label: 'Toutes les alertes' }, ...choices]}
          onChange={(value) => {
            onAlert(choiceOf(value));
          }}
        />
        {several ? (
          <>
            <label className="sr-only" htmlFor={`${id}-creator`}>
              Créatrice
            </label>
            <Select<string>
              id={`${id}-creator`}
              className="hi-select"
              listWidth="options"
              value={creator ?? ''}
              options={[
                { value: '', label: 'Toutes les créatrices' },
                ...creators.map((one) => ({ value: one.id, label: one.displayName })),
              ]}
              onChange={(value) => {
                onCreator(creators.find((one) => one.id === value)?.id ?? null);
              }}
            />
          </>
        ) : null}
      </div>

      {said === null ? null : (
        <p
          className={said.failed ? 'hi-said hi-said--failed' : 'hi-said'}
          role={said.failed ? 'alert' : 'status'}
        >
          {said.text}
        </p>
      )}

      {error !== null && items.length === 0 ? (
        <div className="hi-empty">
          <p>{HISTORY_ERRORS[error]}</p>
          {error === 'unavailable' ? (
            <button type="button" className="nv-btn nv-btn--soft nv-btn--sm" onClick={onRetry}>
              Réessayer
            </button>
          ) : null}
        </div>
      ) : pending && items.length === 0 ? (
        <Skeleton bare />
      ) : items.length === 0 ? (
        <p className="hi-empty">
          {alert !== null
            ? 'Cette alerte n’a pas encore sonné.'
            : 'Aucune alerte n’a encore sonné pour elle.'}
        </p>
      ) : (
        <>
          {unseen.length === 0 ? null : (
            <>
              <div className="hi-head">
                <h2 className="nv-eyebrow hi-head__title">
                  À lire <span className="nv-num">{unseen.length}</span>
                </h2>
                {unseen.length === 1 ? null : (
                  <button
                    type="button"
                    className="nv-btn nv-btn--plain nv-btn--sm"
                    // While another filter is read, the lines shown are the old one's: their newest is no `untilId` for it.
                    disabled={markingAll || stale}
                    aria-busy={markingAll}
                    onClick={() => {
                      void seeAll();
                    }}
                  >
                    {markingAll ? 'Marquage…' : 'Tout est vu'}
                  </button>
                )}
              </div>
              <ul className="nv-list tr-list hi-list" aria-label="À lire" aria-busy={stale}>
                {unseen.map(line)}
              </ul>
            </>
          )}
          {seen.length === 0 ? null : seenOpen ? (
            <>
              <div className="hi-head">
                <h2 className="nv-eyebrow hi-head__title">Déjà vues</h2>
              </div>
              <ul className="nv-list tr-list hi-list" aria-label="Déjà vues" aria-busy={stale}>
                {seen.map(line)}
              </ul>
            </>
          ) : (
            <button
              type="button"
              className="tr-fold"
              onClick={() => {
                setShowsSeen(true);
              }}
            >
              {seen.length === 1 ? 'Voir la dernière déjà vue' : `Voir les ${String(seen.length)} déjà vues`}
              <Icon name="expand" />
            </button>
          )}
          {error === null ? null : (
            <p className="hi-said hi-said--failed" role="alert">
              {HISTORY_ERRORS[error]}
            </p>
          )}
          {hasMore ? (
            <div className="hi-more">
              <button
                type="button"
                className="nv-btn nv-btn--plain nv-btn--sm"
                disabled={stale}
                onClick={onMore}
              >
                Voir plus
              </button>
            </div>
          ) : null}
        </>
      )}
    </Panel>
  );
}

/** One alert of the list: what rang, whose fan, when. */
function Line({
  item,
  creatorName,
  when,
  isOpen,
  onPick,
}: {
  item: AlertTriggerItem;
  /** Shown when the account follows several creators. */
  creatorName: string | undefined;
  when: string;
  isOpen: boolean;
  onPick: () => void;
}): JSX.Element {
  const isSeen = item.seenAt !== null;
  return (
    <li>
      <button
        type="button"
        className="nv-convo tr-row tr-row--open hi-line"
        data-seen={isSeen ? 'true' : undefined}
        aria-current={isOpen ? 'true' : undefined}
        onClick={onPick}
      >
        <span className="nv-convo__main">
          <span className="nv-convo__name hi-line__name">{item.alertName}</span>
          <span className="nv-convo__preview">
            {creatorName === undefined ? fanOf(item) : `${fanOf(item)}, chez ${creatorName}`}
          </span>
        </span>
        <span className="nv-convo__side hi-line__side">
          {isUrgent(item) && !isSeen ? <Urgent /> : null}
          <span className="nv-convo__time">{when}</span>
        </span>
      </button>
    </li>
  );
}

const Urgent = (): JSX.Element => (
  <span className="nv-tag nv-tag--tint" style={{ '--_c': 'var(--nv-danger)' }}>
    Urgent
  </span>
);

/** The alert in plain words, with its two gestures. */
function Detail({
  item,
  creatorName,
  marking,
  failure,
  onBack,
  onOpen,
  onSeen,
}: {
  item: AlertTriggerItem;
  creatorName: string | undefined;
  marking: boolean;
  /** « C'est vu » did not go through: said beside the gesture. */
  failure: string | null;
  onBack: () => void;
  onOpen: () => void;
  onSeen: () => void;
}): JSX.Element {
  const now = useNow();
  return (
    <section className="nv-plate hi-detail" aria-label="Alerte">
      <button type="button" className="nv-btn nv-btn--plain nv-btn--sm hi-detail__back" onClick={onBack}>
        <Icon name="back" />
        Toutes les alertes
      </button>
      <header className="hi-detail__head">
        <h2 className="nv-h2 hi-detail__title">{item.alertName}</h2>
        {isUrgent(item) ? <Urgent /> : null}
      </header>
      <p className="hi-detail__who">
        {fanOf(item)}
        {creatorName === undefined ? '' : `, chez ${creatorName}`}, {whenLine(item.at, now, readerZone())}
      </p>
      <p className="hi-detail__why">
        {frenchSpaces(item.reason)}
        {item.pausedAgent ? ' Lyah ne lui écrit plus : quelqu’un doit lui répondre.' : ''}
      </p>
      <div className="hi-detail__acts">
        <button type="button" className="nv-btn nv-btn--neon" onClick={onOpen}>
          Ouvrir la conversation
        </button>
        {item.seenAt === null ? (
          <button
            type="button"
            className="nv-btn nv-btn--soft"
            disabled={marking}
            aria-busy={marking}
            onClick={onSeen}
          >
            C’est vu
          </button>
        ) : (
          <span className="hi-detail__seen">Déjà vue par l’équipe</span>
        )}
      </div>
      {failure === null ? null : (
        <p className="hi-said hi-said--failed" role="alert">
          {failure}
        </p>
      )}
    </section>
  );
}

function Skeleton({ bare = false }: { bare?: boolean }): JSX.Element {
  const bones = (
    <div className="tr-skeleton" aria-hidden="true">
      <i />
      <i />
      <i />
    </div>
  );
  return bare ? bones : <Panel className="tr-panel">{bones}</Panel>;
}
