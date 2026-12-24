import type { ConversationSummary, CreatorTodo } from '@impera/contracts';
import { placeSegmentThumb } from '@impera/design-system';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';

import { Reader } from './Reader';
import { AGENCY_SUIVI, suiviEyebrow } from './SuiviNav';
import { fetchConversations, fetchSendingStop, giveBack, todosAcrossQuery } from './api';
import { todoLabel } from './reader-model';
import {
  duration,
  groupByHand,
  HAND_TITLES,
  LIST_ORDER_LABELS,
  LIST_ORDERS,
  MODE_MEANINGS,
  NOBODY_ANSWERS,
  mergeConversations,
  onlyConversations,
  orderLines,
  outageWords,
  outageZone,
  readListOrder,
  searchLines,
  sharedMode,
  situationOf,
  sharedLabel,
  STOP_SITUATION,
  storeListOrder,
  subline,
  type Hand,
  type ListOrder,
  type Situation,
} from './view';
import './tracking.css';

import { fansWaiting, queueEntries, toneOf, type QueueEntry } from '@/agent/queue';
import { useCreators } from '@/creators/api';
import { creatorsOverviewQuery } from '@/creators/overview/api';
import { frenchSpaces, initialOf } from '@/lib/utils';
import { useToTalk } from '@/screens/today/to-talk/api';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';
import { Empty, Failure } from '@/shell/states';
import { useBesideList } from '@/shell/useBesideList';

const REFRESH_MS = 30_000;

/** The lines of « À traiter » shown before « Voir les N autres ». */
const QUEUE_SHOWN = 3;

/** The lines of « Toutes » shown before « Voir les N autres ». */
const LIST_SHOWN = 14;

/** What « À répondre » already says, fan by fan: never said a second time above « Toutes ». */
const SAID_BY_ANSWER: ReadonlySet<CreatorTodo['kind']> = new Set([
  'awaiting_approval',
  'unanswered',
  'persona_inactive',
]);

/** Arrow keys of a radio group and the way they move. */
const STEPS: Readonly<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Suivi : d'abord ce qui attend un humain (la file « à traiter », calculée par le serveur), puis toutes les
 * conversations ; une conversation ouverte se lit à droite, et ses brouillons s'y valident (Charles, 19/10 :
 * « Valider dans Suivi »). Personne n'écrit à un fan d'ici : reprendre la main, c'est continuer dans Reveal.
 */
export function TrackingPage({
  selected,
  selectedCreator = null,
  alertAt = null,
  onSelect,
  canDecide,
  canAddCreator,
  liftsStop = false,
  offShift,
  selfScope = false,
  nothingListed,
  nav,
  section = AGENCY_SUIVI,
  only = null,
  agency = false,
}: {
  /**
   * « Toutes », for the owner and an active manager (« ok maquette », 23/12): who waits is « À répondre », so the queue
   * keeps only what that screen does not say, the list is one, in the order chosen, and on a computer its first line is
   * open already.
   */
  agency?: boolean;
  /** The creator the menu's selector is set on, or null for all of them (« Toutes », and every account without it). */
  only?: string | null;
  /** The conversation open in the reader (`/suivi?conversation=<id>`), or null for the list alone. */
  selected: string | null;
  /** The creator the link names for it (`&creatrice=<id>`), read first when she is one of this account's. */
  selectedCreator?: string | null;
  /** The instant of the message that alerted on his age (`&alerte=`): the reader opens on it (ADR 0178). */
  alertAt?: string | null;
  onSelect: (conversationId: string | null) => void;
  /** Owners and chatters decide on drafts and take over; a creator reads. */
  canDecide: boolean;
  /** Créatrices is in the account's rail: the owner adds a creator from there; a team member waits for his. */
  canAddCreator: boolean;
  /** The owner lifts an emergency stop on the Dashboard; anyone else is told to warn his manager (recette CHAT-07). */
  liftsStop?: boolean;
  /**
   * A chatter off shift (EQ-13): said under the title, in place of the empty list. Told whether a conversation is still
   * listed: off shift, the server only lists the one whose handover he took, until he gives it back (ADR 0025).
   */
  offShift?: ((holdsHandover: boolean) => ReactNode) | undefined;
  /**
   * A team member whose scope is `self` (a chatter, ADR 0025): during his shift he reads every conversation of his
   * creator, outside it only the ones he holds; another person's hand is only said, he reads the fan's limits without
   * changing them, and a hand he gives back off shift leaves his list.
   */
  selfScope?: boolean;
  /** What a member whose scope is `self` sees while nothing is listed: what to do, never a blank. */
  nothingListed?: ReactNode;
  /** Suivi's sub-views, for whoever reads the history of the alerts too (P4-01); a chatter has none. */
  nav?: ReactNode;
  /** The section's name above the title: « À répondre » for the agency (écran des fans). */
  section?: string;
}): JSX.Element {
  const creatorsQuery = useCreators();
  const listed = creatorsQuery.data ?? [];
  // The menu's selector set on one creator (ADR 0134 § 3): Suivi reads her alone, as an account that has only her.
  const narrowed = only !== null && listed.some((creator) => creator.id === only);
  const creators = narrowed ? listed.filter((creator) => creator.id === only) : listed;
  const queries = useQueries({
    queries: creators.map((creator) => ({
      queryKey: ['conversations', creator.id],
      queryFn: () => fetchConversations(creator.id),
      refetchInterval: REFRESH_MS,
    })),
  });
  // The emergency stop of each creator, said above the list before any decision (recette CHAT-07).
  const stops = useQueries({
    queries: creators.map((creator) => ({
      queryKey: ['sending-stop', creator.id],
      queryFn: () => fetchSendingStop(creator.id),
      refetchInterval: REFRESH_MS,
    })),
  });
  const stoppedCreators = creators.filter((_, i) => stops[i]?.data === true);
  const isStopped = (creatorId: string): boolean =>
    stoppedCreators.some((creator) => creator.id === creatorId);
  const stoppedNames = stoppedCreators.map((creator) => creator.displayName);
  // The general stop, or only her AI cut (PRO1-12): unread, the stop is said as the general one, as before.
  const overview = useQuery({ ...creatorsOverviewQuery, enabled: stoppedCreators.length > 0 });
  const generalStop = overview.data === undefined || overview.data.some((card) => card.globalStop);
  // An unread stop is never silent: « Valider » may be refused without the screen having said why (relecture #597).
  const stopUnread = stops.some((stop) => stop.isError);
  // « À traiter » of every creator followed, not only the one the Dashboard shows (SUIVI-09).
  const queue = useQuery(todosAcrossQuery);
  const now = useNow();
  const [order, setOrder] = useState<ListOrder>(readListOrder);
  const [search, setSearch] = useState('');
  const [allLines, setAllLines] = useState(false);
  const beside = useBesideList();
  const [allTodos, setAllTodos] = useState(false);
  /** The group of « À traiter » the list is narrowed to (recette 27/11, G14, PRO-10), by its key. */
  const [groupFilter, setGroupFilter] = useState<string | null>(null);
  /**
   * Said once above the list, for a member whose scope is `self`: a hand he just gave back, the conversation gone from
   * his list, or a conversation that closed to him while he read it, his shift over (EQ-13).
   */
  const [notice, setNotice] = useState<string | null>(null);

  const isLoading = creatorsQuery.isPending || queries.some((q) => q.isPending);
  const failed = queries.filter((q) => q.isError);
  const lines = mergeConversations(
    creators.map((creator, i) => ({
      creatorId: creator.id,
      creatorName: creator.displayName,
      items: queries[i]?.data?.items ?? [],
    })),
  );
  const hasMore = queries.some((q) => q.data?.hasMore === true);
  // The order only offers itself once a fan has a desire score: before that, « Les plus chauds » would sort nothing.
  const canOrder = lines.some((l) => l.conversation.desire !== null);
  const shown = searchLines(orderLines(lines, canOrder ? order : 'recent'), search);
  const isSearching = search.trim() !== '';
  // The creator's tag only when the list mixes several: on one creator it says nothing (recette 04/12, L03-12).
  const listedCreators = [...new Set(lines.map((line) => line.creatorId))];
  const showsCreator = listedCreators.length > 1;
  // On his shift, the fan Aujourd'hui says to write to « Maintenant » leads « À toi » here too (L03-11).
  const shiftCreator = selfScope && listedCreators.length === 1 ? (listedCreators[0] ?? null) : null;
  const toTalk = useToTalk(shiftCreator ?? '', shiftCreator !== null).data;
  const nowConversation =
    toTalk === undefined
      ? null
      : ((toTalk.waiting[0] ?? toTalk.newcomers[0] ?? toTalk.silent[0])?.conversationId ?? null);
  const mode = sharedMode(lines);
  const retry = (): void => {
    if (creatorsQuery.isError) void creatorsQuery.refetch();
    for (const q of failed) void q.refetch();
    if (queue.isError) void queue.refetch();
  };
  // Each line of the queue carries its creator: its conversation opens with her id.
  const todos = (queue.data?.items ?? []).filter(
    (todo) => (!narrowed || todo.creatorId === only) && !(agency && SAID_BY_ANSWER.has(todo.kind)),
  );
  // « Nothing for you » only once the queue answered: a queue in error or on its way may hide an urgency (relecture #538).
  const isQueueEmpty = queue.isSuccess && todos.length === 0;
  // The gravest first (the server's order): three lines keep the search and the list above the fold; the one open stays.
  // A fourth line is shown rather than hidden alone, so at least two hide behind « Voir les N autres ».
  // One line per failure of the agent, sorted by the screen itself (recette AGT-05).
  const entries = queueEntries(todos);
  const isOpenEntry = (entry: QueueEntry<CreatorTodo>): boolean =>
    entry.kind === 'one'
      ? entry.todo.conversationId === selected
      : entry.todos.some((t) => t.conversationId === selected);
  const openIndex = entries.findIndex(isOpenEntry);
  const shownTodos =
    allTodos || entries.length <= QUEUE_SHOWN + 1 || openIndex >= QUEUE_SHOWN
      ? entries
      : entries.slice(0, QUEUE_SHOWN);
  const hiddenTodos = entries.length - shownTodos.length;
  // The list narrowed to a group's fans while that group is still there: given back, the list is whole again.
  const filterGroup = entries.find(
    (entry): entry is Extract<QueueEntry<CreatorTodo>, { kind: 'group' }> =>
      entry.kind === 'group' && entry.key === groupFilter,
  );
  const narrowedLines =
    filterGroup === undefined
      ? shown
      : onlyConversations(
          shown,
          filterGroup.todos.map((todo) => todo.conversationId),
        );
  // No model answers (recette 27/11, A9): said once above everything, at her clock when her creators share one.
  const aiOutage = queue.data?.aiOutage ?? null;
  // Beside the list, its first line is open already: never an empty pane to fill by hand.
  const shownId = selected ?? (agency && beside ? (narrowedLines[0]?.conversation.id ?? null) : null);
  const open =
    shownId === null
      ? null
      : (lines.find((l) => l.conversation.id === shownId)?.creatorId ??
        creators.find((c) => c.id === selectedCreator)?.id ??
        todos.find((t) => t.conversationId === shownId)?.creatorId ??
        null);
  // Folded, the one open stays in sight; one more is shown rather than hidden alone.
  const foldsLines =
    agency &&
    !allLines &&
    !isSearching &&
    narrowedLines.length > LIST_SHOWN + 1 &&
    narrowedLines.findIndex((l) => l.conversation.id === shownId) < LIST_SHOWN;
  const flatLines = foldsLines ? narrowedLines.slice(0, LIST_SHOWN) : narrowedLines;

  const oneName = creators.length === 1 ? creators[0]?.displayName : undefined;
  return (
    <Page className={selected === null ? 'tr-page' : 'tr-page tr-is-reading'}>
      <PageHeader
        // With its tabs, the section above and the open tab as the title (recette visuelle 16/11, T2); a chatter's Suivi
        // is one screen, named by the section itself.
        eyebrow={nav === undefined ? oneName : suiviEyebrow(oneName, section)}
        title={nav === undefined ? AGENCY_SUIVI : screenLabel('/suivi/conversations')}
        // Only what the mode means: the panels say the rest themselves (D-03).
        // Off shift or away, he decides nothing: what the mode asks of him is not his to read (EQ-13).
        // During an outage no draft comes: the mode's promise would be false, and the banner below says it (A9).
        lead={
          agency || offShift !== undefined || aiOutage !== null || mode === null
            ? undefined
            : MODE_MEANINGS[mode]
        }
        tabs={nav}
      />
      {offShift?.(lines.length > 0)}
      {stoppedNames.length === 0 ? null : (
        <StopBanner
          general={generalStop}
          stoppedNames={stoppedNames}
          names={creators.length > 1 ? stoppedNames : []}
          liftsStop={liftsStop}
          creatorId={stoppedCreators.length === 1 ? stoppedCreators[0]?.id : undefined}
        />
      )}
      {aiOutage === null ? null : (
        <Panel className="tr-stop">
          <p className="tr-stop__in" role="status">
            <span className="nv-orb nv-tone--bad" aria-hidden="true" />
            <strong>{outageWords(aiOutage, outageZone(creators.map((creator) => creator.timezone)))}</strong>
          </p>
        </Panel>
      )}
      {stopUnread && stoppedNames.length === 0 ? (
        <Panel className="tr-stop">
          <p className="tr-stop__in" role="status">
            <span className="nv-orb nv-tone--warn" aria-hidden="true" />
            <span>
              L’arrêt d’urgence n’a pas pu être lu.{' '}
              {'Si un envoi est refusé, c’est peut-être lui\u00a0: réessaie dans un instant.'}
            </span>
          </p>
        </Panel>
      ) : null}
      {creatorsQuery.isError || (failed.length > 0 && lines.length === 0) ? (
        <Failure onRetry={retry} />
      ) : isLoading && lines.length === 0 ? (
        <Panel className="tr-panel">
          <div className="tr-skeleton" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
        </Panel>
      ) : creators.length === 0 && canAddCreator ? (
        <Notice icon={<Icon name="fans" size={20} />} title="Aucune créatrice pour l’instant.">
          <Link to="/creatrices" className="nv-btn nv-btn--soft nv-btn--sm">
            Ajouter une créatrice
          </Link>
        </Notice>
      ) : // Off shift with nothing listed: the banner above says it all, never « no conversation yet ».
      offShift !== undefined && lines.length === 0 && todos.length === 0 && !queue.isError ? (
        noticeOf(notice)
      ) : (creators.length === 0 || (selfScope && lines.length === 0 && isQueueEmpty)) &&
        nothingListed !== undefined ? (
        <>
          {noticeOf(notice)}
          {nothingListed}
        </>
      ) : creators.length === 0 && isQueueEmpty ? (
        <Notice
          icon={<Icon name="message" size={20} />}
          title="Rien pour toi pour l’instant."
          text="Les conversations des créatrices qui te sont confiées arrivent ici."
        />
      ) : (
        <div className="tr-layout">
          <div className="tr-side">
            {noticeOf(notice)}
            {/* An unread queue is never silent: an urgency may be missing from it. */}
            {queue.isError ? (
              <Panel className="tr-panel" title="À traiter">
                <Failure inline className="tr-queue-error" onRetry={retry}>
                  Une urgence peut manquer ici : réessaie dans un instant.
                </Failure>
              </Panel>
            ) : null}
            {todos.length === 0 ? null : (
              <Panel className="tr-panel" title="À traiter">
                <ul className="nv-list tr-list" aria-label="À traiter">
                  {shownTodos.map((entry) =>
                    entry.kind === 'one' ? (
                      <QueueRow
                        key={`${entry.todo.creatorId}-${entry.todo.id}`}
                        todo={entry.todo}
                        withCreator={creators.length > 1}
                        isOpen={isOpenEntry(entry)}
                        onOpen={() => {
                          onSelect(entry.todo.conversationId);
                        }}
                      />
                    ) : (
                      <QueueGroupRow
                        key={`group-${entry.oldest.creatorId}-${entry.cause}`}
                        group={entry}
                        canGiveBack={canDecide && !selfScope}
                        withCreator={creators.length > 1}
                        isFiltering={filterGroup?.key === entry.key}
                        onFilter={() => {
                          setGroupFilter((current) => (current === entry.key ? null : entry.key));
                        }}
                        onShowAll={() => {
                          setGroupFilter(null);
                        }}
                      />
                    ),
                  )}
                </ul>
                {hiddenTodos === 0 ? null : (
                  <p className="tr-more tr-more--action">
                    <button
                      type="button"
                      className="nv-btn nv-btn--plain nv-btn--sm"
                      onClick={() => {
                        setAllTodos(true);
                      }}
                    >
                      {`Voir les ${String(hiddenTodos)} autres`}
                    </button>
                  </p>
                )}
              </Panel>
            )}
            {lines.length === 0 ? (
              <Notice
                title="Aucune conversation pour l’instant."
                text="La première apparaît ici dès qu’un fan écrit sur Reveal."
              />
            ) : (
              <Panel className="tr-panel" title={todos.length === 0 ? undefined : 'Toutes les conversations'}>
                <label className="tr-search">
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
                {canOrder ? (
                  <OrderControl
                    order={order}
                    onChange={(next) => {
                      setOrder(next);
                      storeListOrder(next);
                    }}
                  />
                ) : null}
                <div className="nv-scroll">
                  {isSearching && narrowedLines.length === 0 ? (
                    <p className="tr-more">Aucun fan ne porte ce pseudo dans la liste.</p>
                  ) : null}
                  {agency ? (
                    <ul className="nv-list tr-list" aria-label="Conversations">
                      {flatLines.map(({ conversation, creatorId, creatorName }) => (
                        <AgencyRow
                          key={conversation.id}
                          conversation={conversation}
                          creatorName={creatorName}
                          tint={creators.find((creator) => creator.id === creatorId)?.tint ?? null}
                          stopped={isStopped(creatorId)}
                          now={now}
                          isOpen={conversation.id === shownId}
                          onOpen={() => {
                            onSelect(conversation.id);
                          }}
                        />
                      ))}
                    </ul>
                  ) : (
                    // Grouped by who acts (CHAT-22): the state is said by the group, not on every line.
                    <div role="group" aria-label="Conversations" className="tr-groups">
                      {groupByHand(narrowedLines, selfScope, canDecide).map((group) => {
                        // In « À toi », a state all its lines share is said once, by the title (PIL-10).
                        const shared =
                          group.hand === 'yours'
                            ? sharedLabel(
                                group.lines.map(
                                  (line) =>
                                    rowSituation(line.conversation, selfScope, isStopped(line.creatorId))
                                      .label,
                                ),
                              )
                            : null;
                        return (
                          <section key={group.hand} className="tr-group" aria-label={HAND_TITLES[group.hand]}>
                            <h3 className="nv-eyebrow tr-group__title">
                              {HAND_TITLES[group.hand]}
                              {group.hand === 'yours' || group.hand === 'touched' ? (
                                <span className="tr-group__count">{group.lines.length}</span>
                              ) : null}
                              {shared === null ? null : <span>{shared}</span>}
                            </h3>
                            <ul className="nv-list tr-list" aria-label={HAND_TITLES[group.hand]}>
                              {nowFirst(group.lines, nowConversation).map(
                                ({ conversation, creatorId, creatorName }) => (
                                  <Row
                                    key={conversation.id}
                                    conversation={conversation}
                                    hand={group.hand}
                                    saidByGroup={shared !== null}
                                    selfScope={selfScope}
                                    creatorName={showsCreator ? creatorName : undefined}
                                    isNow={conversation.id === nowConversation}
                                    stopped={isStopped(creatorId)}
                                    now={now}
                                    isOpen={conversation.id === selected}
                                    onOpen={() => {
                                      setNotice(null);
                                      onSelect(conversation.id);
                                    }}
                                  />
                                ),
                              )}
                            </ul>
                          </section>
                        );
                      })}
                    </div>
                  )}
                  {foldsLines ? (
                    <button
                      type="button"
                      className="tr-fold"
                      onClick={() => {
                        setAllLines(true);
                      }}
                    >
                      {`Voir les ${String(narrowedLines.length - flatLines.length)} autres`}
                      <Icon name="expand" />
                    </button>
                  ) : null}
                  {hasMore ? (
                    <p className="tr-more">
                      {isSearching
                        ? 'Seules les plus récentes sont affichées : la recherche ne porte que sur elles.'
                        : canOrder && order === 'hot'
                          ? 'Seules les plus récentes sont affichées : le classement ne porte que sur elles.'
                          : 'Seules les plus récentes sont affichées.'}
                    </p>
                  ) : null}
                </div>
              </Panel>
            )}
          </div>
          {shownId === null ? (
            <section className="nv-plate tr-reader tr-reader--idle" aria-label="Conversation">
              <Empty icon={<Icon name="message" size={20} />} title="Choisis une conversation à gauche." />
            </section>
          ) : open === null ? (
            <section className="nv-plate tr-reader" aria-label="Conversation">
              <Empty title="Cette conversation n’est pas dans la liste." />
            </section>
          ) : (
            <Reader
              key={shownId}
              creatorId={open}
              conversationId={shownId}
              alertAt={open === selectedCreator ? alertAt : null}
              canDecide={canDecide}
              selfScope={selfScope}
              stopAhead={isStopped(open)}
              // Off shift, only the conversations he holds are listed: the way back says so.
              backLabel={offShift === undefined ? undefined : 'Tes conversations'}
              onClose={() => {
                onSelect(null);
              }}
              onReleased={
                selfScope
                  ? (fan) => {
                      setNotice(`Main rendue à Lyah pour ${fan}\u00a0: ta note est gardée.`);
                      onSelect(null);
                    }
                  : undefined
              }
              onClosedToYou={
                selfScope
                  ? () => {
                      setNotice(
                        'Cette conversation n’est plus ouverte pour toi\u00a0: hors de ton shift, seules celles dont tu as la main restent ici.',
                      );
                      onSelect(null);
                    }
                  : undefined
              }
            />
          )}
        </div>
      )}
    </Page>
  );
}

/**
 * « Récents · Les plus chauds » above the list (P3-12): a choice of the reader, remembered on the device, never the
 * default. « À traiter » stays above it whatever the order.
 */
function OrderControl({
  order,
  onChange,
}: {
  order: ListOrder;
  onChange: (order: ListOrder) => void;
}): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const index = LIST_ORDERS.indexOf(order);
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = LIST_ORDERS[(index + step + LIST_ORDERS.length) % LIST_ORDERS.length] ?? order;
    ref.current?.querySelector<HTMLButtonElement>(`[data-order="${next}"]`)?.focus();
    onChange(next);
  };

  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    // First paint in place; later changes slide.
    placeSegmentThumb(
      element,
      index,
      LIST_ORDERS.length,
      placed.current ? (thumbRef.current ?? undefined) : undefined,
    );
    placed.current = true;
  }, [index]);

  return (
    <div className="tr-order">
      <div
        className="nv-seg nv-glass nv-glass--thin"
        role="radiogroup"
        aria-label="Ordre de la liste"
        ref={ref}
        onKeyDown={onKeyDown}
      >
        <span className="nv-seg__thumb nv-glass nv-glass--thin" ref={thumbRef} aria-hidden="true" />
        {LIST_ORDERS.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            className="nv-seg__opt"
            data-order={option}
            aria-checked={option === order}
            tabIndex={option === order ? 0 : -1}
            onClick={() => {
              onChange(option);
            }}
          >
            {LIST_ORDER_LABELS[option]}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A line of « À traiter »: whose fan when several creators are followed, what it is, why it waits, since when. */
function QueueRow({
  todo,
  withCreator,
  isOpen,
  onOpen,
}: {
  todo: CreatorTodo;
  withCreator: boolean;
  isOpen: boolean;
  onOpen: () => void;
}): JSX.Element {
  return (
    <li>
      <button
        type="button"
        className="nv-convo tr-row tr-row--open"
        aria-current={isOpen ? 'true' : undefined}
        onClick={onOpen}
      >
        <span className={`nv-dot nv-tone--${toneOf(todo)}`} aria-hidden="true" />
        <span className="nv-convo__main">
          {/* The fan first: the chatter looks for a fan, then reads why he waits (D-03). */}
          <span className="nv-convo__name">
            {todo.title}
            <span className="tr-cause"> · {todoLabel(todo)}</span>
            {withCreator ? <span className="tr-cause"> · {todo.creatorName}</span> : null}
          </span>
          <span className="nv-convo__preview tr-why">{frenchSpaces(todo.why)}</span>
        </span>
        <span className="nv-convo__side tr-wait">{duration(todo.waitingMinutes)}</span>
      </button>
    </li>
  );
}

/**
 * One failure of the agent behind several fans (recette AGT-05): the cause first, how many fans wait, the sentence and
 * the longest wait of them. A click narrows the list to these fans, a second one gives it back whole (recette 27/11,
 * G14, PRO-10). A missing persona names its creator; the others are everyone's.
 */
function QueueGroupRow({
  group,
  canGiveBack,
  withCreator,
  isFiltering,
  onFilter,
  onShowAll,
}: {
  group: Extract<QueueEntry<CreatorTodo>, { kind: 'group' }>;
  /** The owner or a manager: the agent's hand given back to every fan behind an outage at once (recette 27/11, G14). */
  canGiveBack: boolean;
  withCreator: boolean;
  /** The list shows these fans only. */
  isFiltering: boolean;
  onFilter: () => void;
  onShowAll: () => void;
}): JSX.Element {
  const { oldest } = group;
  // Only once a model answers again (A9, PARC-04): during the outage the hand given back would come straight back.
  const givesBack =
    group.cause === 'budget' || (group.cause === 'llm_unavailable' && oldest.voiceBack === true);
  return (
    <li className="tr-group">
      <button
        type="button"
        className="nv-convo tr-row tr-row--open"
        aria-pressed={isFiltering}
        title={isFiltering ? 'Revoir toute la liste' : 'Voir seulement ces fans dans la liste'}
        onClick={onFilter}
      >
        <span className={`nv-dot nv-tone--${toneOf(oldest)}`} aria-hidden="true" />
        <span className="nv-convo__main">
          <span className="nv-convo__name">
            {todoLabel(oldest)}
            <span className="tr-cause"> · {fansWaiting(group.todos.length)}</span>
            {withCreator && group.cause === 'persona_inactive' ? (
              <span className="tr-cause"> · {oldest.creatorName}</span>
            ) : null}
          </span>
          <span className="nv-convo__preview tr-why">{frenchSpaces(oldest.why)}</span>
        </span>
        <span className="nv-convo__side tr-wait">{duration(oldest.waitingMinutes)}</span>
      </button>
      {/* Said under the group just pressed, where the eye is: on a phone the list below is out of sight (PRO-10). */}
      {isFiltering ? (
        <p className="tr-group__filter" role="status">
          <span>{`Seulement les ${fansWaiting(group.todos.length)} de « ${todoLabel(oldest)} » dans la liste.`}</span>
          <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" onClick={onShowAll}>
            Tout afficher
          </button>
        </p>
      ) : null}
      {canGiveBack && givesBack ? <GiveBackAll todos={group.todos} /> : null}
    </li>
  );
}

/**
 * « Rendre la main à l'agent » for every fan an outage gave the chatters (recette 27/11, G14): one by one, as the
 * reader does, the count said as it goes. A fan a chatter already answers keeps his hand: the server refuses it. Many
 * fans at once are confirmed first, with their count (recette L02-16): a hand given back is not taken back by a click.
 */
function GiveBackAll({ todos }: { todos: readonly CreatorTodo[] }): JSX.Element {
  const queryClient = useQueryClient();
  const [state, setState] = useState<{ readonly done: number; readonly refused: number } | null>(null);
  const [asking, setAsking] = useState(false);
  const running = state !== null && state.done + state.refused < todos.length;
  const run = async (): Promise<void> => {
    let done = 0;
    let refused = 0;
    setState({ done, refused });
    for (const todo of todos) {
      const decision = await giveBack(todo.creatorId, todo.conversationId);
      if (decision.ok) done += 1;
      else refused += 1;
      setState({ done, refused });
    }
    await queryClient.invalidateQueries();
  };
  return (
    <div className="tr-group__act">
      <p className="tr-group__note">
        {state === null
          ? 'Lyah répond de nouveau ? Rends-lui la main d’un coup : elle répond tout de suite à ceux qui attendent sa réponse.'
          : running
            ? `Main rendue à ${String(state.done)} sur ${String(todos.length)}…`
            : `Main rendue à ${String(state.done)} fan${state.done > 1 ? 's' : ''}${state.refused > 0 ? `, ${String(state.refused)} gardé${state.refused > 1 ? 's' : ''} par un chatteur` : ''}.`}
      </p>
      {state !== null && !running ? null : asking && state === null ? (
        <div className="tr-group__confirm" role="group" aria-label="Confirmer">
          <span>{`Rendre la main à Lyah pour ${fansWaiting(todos.length)} ?`}</span>
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            onClick={() => {
              setAsking(false);
              void run();
            }}
          >
            Confirmer
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm"
            onClick={() => {
              setAsking(false);
            }}
          >
            Annuler
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          disabled={running}
          onClick={() => {
            if (todos.length > 1) setAsking(true);
            else void run();
          }}
        >
          {`Rendre la main à Lyah (${String(todos.length)})`}
        </button>
      )}
    </div>
  );
}

/**
 * A conversation of the list: his pseudo first, his messages without an answer and whose fan he is beside it (D-03),
 * when he wrote under it. The state shows only where it tells something: in « À toi », why a person must act; elsewhere
 * the group's title says it, but for a pause and another person's hand (CHAT-22, EQ-13).
 */
/** Where a line stands: a draft held by her emergency stop never says « Réponse prête » (CHAT-07). */
function rowSituation(conversation: ConversationSummary, selfScope: boolean, stopped: boolean): Situation {
  return stopped && conversation.state === 'awaiting_approval'
    ? STOP_SITUATION
    : situationOf(conversation, selfScope);
}

/** « Un humain répond » after « À toi · 30 »: the group's title goes on in lower case. */
const lowerFirst = (text: string): string => text.charAt(0).toLocaleLowerCase('fr') + text.slice(1);

/** The line Aujourd'hui names « Maintenant » first, the others in their order (L03-11). */
function nowFirst<T extends { readonly conversation: ConversationSummary }>(
  lines: readonly T[],
  nowConversation: string | null,
): readonly T[] {
  if (nowConversation === null) return lines;
  const lead = lines.find((line) => line.conversation.id === nowConversation);
  return lead === undefined ? lines : [lead, ...lines.filter((line) => line !== lead)];
}

function Row({
  conversation,
  hand,
  saidByGroup,
  selfScope,
  creatorName,
  isNow = false,
  stopped,
  now,
  isOpen,
  onOpen,
}: {
  conversation: ConversationSummary;
  /** The fan Aujourd'hui's « À qui parler » names first, said by the same word (recette 04/12, L03-11). */
  isNow?: boolean;
  /** The group the line is in: its state is said once, by the group. */
  hand: Hand;
  /** Every line of « À toi » says the same: its title says it, the line does not. */
  saidByGroup: boolean;
  /** A member whose scope is `self`: another person's hand is said beside it, in the quiet ones. */
  selfScope: boolean;
  /** Shown beside his pseudo when the account sees several creators, never cut. */
  creatorName: string | undefined;
  /** Her emergency stop is on: a draft waits for it to be lifted, so the line never says « Réponse prête » (CHAT-07). */
  stopped: boolean;
  now: Date;
  isOpen: boolean;
  onOpen: () => void;
}): JSX.Element {
  const name = conversation.fanDisplayName.trim() === '' ? 'Fan sans nom' : conversation.fanDisplayName;
  const line = subline(conversation, now);
  const situation = rowSituation(conversation, selfScope, stopped);
  // Outside « À toi », only a pause and another person's hand are worth a word: the group says the rest. His age is
  // said in the reader's badge, tint included, in every group (Design, 04/12).
  const ageSaid = conversation.ageState !== null || conversation.ageMuted;
  const touched = hand === 'touched';
  const says = ageSaid
    ? 'pill'
    : touched
      ? null
      : hand === 'yours'
        ? saidByGroup
          ? null
          : 'pill'
        : conversation.state === 'paused' || conversation.state === 'human'
          ? 'word'
          : null;
  return (
    <li className="nv-enter">
      <button
        type="button"
        className={touched ? 'nv-convo tr-row tr-row--open tr-row--waits' : 'nv-convo tr-row tr-row--open'}
        aria-current={isOpen ? 'true' : undefined}
        onClick={onOpen}
      >
        <span className="nv-avatar nv-avatar--sm" aria-hidden="true">
          {initialOf(name)}
        </span>
        <span className="nv-convo__main">
          <span className="nv-convo__name tr-row__name">
            <span className="tr-row__pseudo">{name}</span>
            {/* What it counts: his messages since the last answer, which reading does not lower (CHAT-13). */}
            {conversation.unreadCount > 0 ? (
              <span
                className="tr-unread nv-num"
                aria-label={`${String(conversation.unreadCount)} sans réponse`}
              >
                {conversation.unreadCount}
              </span>
            ) : null}
            {creatorName === undefined ? null : (
              <span className="nv-tag nv-tag--declared tr-row__creator">{creatorName}</span>
            )}
            {isNow ? (
              <span className="nv-tag nv-tag--tint tr-row__now" style={{ '--_c': 'var(--nv-success)' }}>
                Maintenant
              </span>
            ) : null}
          </span>
          {touched ? null : (
            <span className="nv-convo__preview">
              {line.band === null ? line.text : `${line.text} · ${line.band}`}
            </span>
          )}
        </span>
        {touched && conversation.lastInboundAt !== null ? (
          <b className="nv-num tr-line__when tr-line__when--bad">
            {waitedSince(conversation.lastInboundAt, now)}
          </b>
        ) : null}
        {says === null ? null : (
          <span className="nv-convo__side">
            {says === 'pill' ? (
              <span className={`nv-status ${situation.pill}`}>
                <span className="nv-status__dot" />
                {situation.label}
              </span>
            ) : (
              <span className="nv-meta">{situation.label}</span>
            )}
          </span>
        )}
      </button>
    </li>
  );
}

/** « 14 h »: how long ago he last wrote. */
const waitedSince = (at: string, now: Date): string =>
  duration(Math.max(0, Math.floor((now.getTime() - Date.parse(at)) / 60_000)));

/** A line of « Toutes »: his pseudo, whose fan he is and his desire, since when he waits and who has to act. */
function AgencyRow({
  conversation,
  creatorName,
  tint,
  stopped,
  now,
  isOpen,
  onOpen,
}: {
  conversation: ConversationSummary;
  creatorName: string;
  tint: number | null;
  stopped: boolean;
  now: Date;
  isOpen: boolean;
  onOpen: () => void;
}): JSX.Element {
  const name = conversation.fanDisplayName.trim() === '' ? 'Fan sans nom' : conversation.fanDisplayName;
  const { band } = subline(conversation, now);
  const situation = rowSituation(conversation, false, stopped);
  const nobody = situation.label === NOBODY_ANSWERS || situation.label === 'Sans réponse';
  return (
    <li>
      <button
        type="button"
        className="nv-convo tr-row tr-row--open"
        aria-current={isOpen ? 'true' : undefined}
        onClick={onOpen}
      >
        <Avatar kind="creator" name={creatorName} tint={tint} size={32} />
        <span className="nv-convo__main">
          <span className="nv-convo__name tr-line__name">{name}</span>
          <span className="nv-convo__preview">
            {`chez ${creatorName}`}
            {band === null ? null : `, ${band}`}
          </span>
        </span>
        <span className="nv-convo__side tr-line__side">
          <b className={nobody ? 'nv-num tr-line__when tr-line__when--bad' : 'nv-num tr-line__when'}>
            {/* His age stops everyone: he waits for nobody's answer, as in her fans (ADR 0178 § 8). */}
            {conversation.ageMuted
              ? 'À l’arrêt'
              : conversation.lastInboundAt === null
                ? 'Pas encore écrit'
                : waitedSince(conversation.lastInboundAt, now)}
          </b>
          {situation.hand === 'quiet' ? null : (
            <span className="tr-line__says">{nobody ? 'sans réponse' : lowerFirst(situation.label)}</span>
          )}
        </span>
      </button>
    </li>
  );
}

/**
 * What a chatter is told once above his list: the hand he gave back went through (CHAT-08), or the conversation he read
 * closed to him (EQ-13). A non-breaking space keeps « : » on its word's line.
 */
function noticeOf(text: string | null): JSX.Element | null {
  if (text === null) return null;
  return (
    <p className="tr-released" role="status">
      {text}
    </p>
  );
}

function Notice({
  title,
  text,
  icon,
  children,
}: {
  title: string;
  /** What brings it; left out when there is a gesture. */
  text?: string;
  /** The icon of the subject, from the dictionary (Nuit pro: no picture). */
  icon?: JSX.Element;
  children?: JSX.Element;
}): JSX.Element {
  return (
    <Empty
      plate
      title={title}
      {...(icon === undefined ? {} : { icon })}
      {...(children === undefined ? { children: text } : { action: children })}
    />
  );
}

/** The clock the « il y a » lines read, ticking every minute. */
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

/**
 * The emergency stop, said before a decision (recette CHAT-07): in amber, like every warning, with what this reader can
 * do about it. `names` lists the creators it holds when Suivi shows several; empty for one creator, or all of them.
 */
function StopBanner({
  general,
  stoppedNames,
  names,
  liftsStop,
  creatorId,
}: {
  /** The agency's general stop; otherwise only her AI is cut, and it is said so, never « arrêt d'urgence » (PRO1-12). */
  general: boolean;
  /** Every creator stopped, for a cut that is hers alone. */
  stoppedNames: readonly string[];
  names: readonly string[];
  liftsStop: boolean;
  /** The one creator stopped: the link opens her page, where her stop is lifted. */
  creatorId: string | undefined;
}): JSX.Element {
  const whom = names.length === 0 ? '' : ` pour ${names.join(', ')}`;
  // Only what is stopped: another creator followed here keeps sending (recette CHAT-07, v2).
  const whose = names.length > 1 ? 'Leurs envois' : names.length === 1 ? 'Ses envois' : 'Les envois';
  return (
    <Panel className="tr-stop">
      <p className="tr-stop__in" role="status">
        <span className="nv-orb nv-tone--warn" aria-hidden="true" />
        <span>
          <strong>
            {general
              ? `L’arrêt d’urgence est actif${whom}.`
              : `Lyah est coupée pour ${stoppedNames.join(', ')}.`}
          </strong>{' '}
          {liftsStop ? (
            <>
              {general || creatorId === undefined ? (
                <>
                  Rien ne part tant qu’{general ? 'il n’est pas levé' : 'elle n’est pas rallumée'} sur le{' '}
                  <Link to="/" className="tr-stop__link">
                    Dashboard
                  </Link>
                </>
              ) : (
                <>
                  Rien ne part tant qu’elle n’est pas rallumée depuis{' '}
                  <Link to="/" search={{ creatrice: creatorId }} className="tr-stop__link">
                    sa page
                  </Link>
                </>
              )}
              .
            </>
          ) : (
            `${whose} sont en pause\u00a0: préviens ton responsable si ça dure.`
          )}
        </span>
      </p>
    </Panel>
  );
}
