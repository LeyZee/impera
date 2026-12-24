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

import { FanGroup, focusLine, lastWords, waitingTitle, type FanLineView } from './FanList';
import { Reader } from './Reader';
import { AGENCY_SUIVI, suiviEyebrow } from './SuiviNav';
import { fetchConversations, fetchSendingStop, giveBack, todosAcrossQuery } from './api';
import { todoLabel } from './reader-model';
import {
  duration,
  fanWaits,
  groupByHand,
  groupByTask,
  isTodo,
  HAND_TITLES,
  LIST_ORDER_LABELS,
  LIST_ORDERS,
  MODE_MEANINGS,
  mergeConversations,
  onlyConversations,
  orderLines,
  outageWords,
  outageZone,
  readListOrder,
  searchLines,
  sharedMode,
  situationOf,
  STOP_SITUATION,
  storeListOrder,
  type Line,
  type ListOrder,
  type Situation,
} from './view';
import './tracking.css';

import { fansWaiting, queueEntries, toneOf, type QueueEntry } from '@/agent/queue';
import { useCreators } from '@/creators/api';
import { creatorsOverviewQuery } from '@/creators/overview/api';
import { frenchSpaces } from '@/lib/utils';
import { useToTalk } from '@/screens/today/to-talk/api';
import { Icon } from '@/shell/Icon';
import { Select } from '@/shell/Select';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';
import { Empty, Failure } from '@/shell/states';
import { useBesideList } from '@/shell/useBesideList';

const REFRESH_MS = 30_000;

/** The lines of « À traiter » shown before « Voir les N autres ». */
const QUEUE_SHOWN = 3;

/** The lines of a list in one order shown before « Voir les N autres ». */
const LIST_SHOWN = 14;

/** What « À répondre » already says, fan by fan: never said a second time above « Toutes ». */
const SAID_BY_ANSWER: ReadonlySet<CreatorTodo['kind']> = new Set([
  'awaiting_approval',
  'unanswered',
  'persona_inactive',
]);

/** What his line in the list already says by its group: never a second time above it. */
const SAID_BY_LINE: ReadonlySet<CreatorTodo['kind']> = new Set([
  'awaiting_approval',
  'unanswered',
  'send_failed',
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
  /** A chatter's list: who waits for him, or everyone. */
  const [everyone, setEveryone] = useState(false);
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
  const chosenOrder = order === 'hot' && !canOrder ? 'recent' : order;
  const shown = searchLines(orderLines(lines, chosenOrder), search);
  const isSearching = search.trim() !== '';
  const listedCreators = [...new Set(lines.map((line) => line.creatorId))];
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
  const scopedTodos = (queue.data?.items ?? []).filter((todo) => !narrowed || todo.creatorId === only);
  // The agency and a chatter read one list: a fan on it says why he is there on his own line, never twice. What one
  // failure gives several fans (an outage) and a fan out of the list stay above it.
  const oneList = agency || selfScope;
  const listedIds: ReadonlySet<string> = new Set(lines.map((line) => line.conversation.id));
  const alone = new Set(
    queueEntries(scopedTodos).flatMap((entry) => (entry.kind === 'one' ? [entry.todo.id] : [])),
  );
  const todos = scopedTodos.filter(
    (todo) =>
      !(agency && SAID_BY_ANSWER.has(todo.kind)) &&
      !(oneList && alone.has(todo.id) && listedIds.has(todo.conversationId)),
  );
  const todoOf = (conversationId: string): CreatorTodo | undefined =>
    scopedTodos.find((todo) => todo.conversationId === conversationId);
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
  const flat = isSearching || chosenOrder !== 'recent';
  const tasks = groupByTask(narrowedLines).map((group) => ({
    ...group,
    lines: nowFirst(group.lines, nowConversation),
  }));
  const waitingTasks = tasks.filter((group) => isTodo(group.task));
  const waitingCount = groupByTask(lines)
    .filter((group) => isTodo(group.task))
    .reduce((sum, group) => sum + group.lines.length, 0);
  const groups: readonly { readonly title: string | null; readonly lines: readonly Line[] }[] = selfScope
    ? everyone
      ? flat
        ? [{ title: null, lines: narrowedLines }]
        : tasks
      : waitingTasks
    : flat
      ? [{ title: null, lines: narrowedLines }]
      : groupByHand(narrowedLines, false, canDecide).map((group) => ({
          title: HAND_TITLES[group.hand],
          lines: group.lines,
        }));
  const ordered = groups.flatMap((group) => group.lines);
  // Beside the list, its first line is open already: never an empty pane to fill by hand.
  const shownId = selected ?? (oneList && beside ? (ordered[0]?.conversation.id ?? null) : null);
  const open =
    shownId === null
      ? null
      : (lines.find((l) => l.conversation.id === shownId)?.creatorId ??
        creators.find((c) => c.id === selectedCreator)?.id ??
        todos.find((t) => t.conversationId === shownId)?.creatorId ??
        null);
  // « Fan suivant »: the next one a person must answer, in the order of the list; never one Lyah or someone else has.
  const queueIds: string[] = groupByTask(shown)
    .filter((group) => isTodo(group.task) && group.task !== 'mine')
    .flatMap((group) => group.lines.map((line) => line.conversation.id));
  const at = shownId === null ? -1 : queueIds.indexOf(shownId);
  const nextId = [...queueIds.slice(at + 1), ...queueIds.slice(0, Math.max(0, at))].find(
    (id) => id !== shownId,
  );
  const viewOf = ({ conversation, creatorId, creatorName }: Line): FanLineView =>
    lineView({
      conversation,
      creatorName,
      tint: creators.find((creator) => creator.id === creatorId)?.tint ?? null,
      todo: todoOf(conversation.id),
      situation: rowSituation(conversation, selfScope, isStopped(creatorId)),
      isNow: conversation.id === nowConversation,
      now,
    });

  const nameOfOpen = creators.find((creator) => creator.id === open)?.displayName;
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
        <div className="tr-layout ws">
          <div className="tr-side ws-list">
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
              <>
                <div className="ws-list__head">
                  {selfScope ? (
                    <h2 className="nv-h2 ws-list__title nv-num">{waitingTitle(waitingCount)}</h2>
                  ) : null}
                  {selfScope ? (
                    <Segments
                      label="Qui montrer"
                      options={[
                        { value: 'waiting', label: 'Attendent' },
                        { value: 'all', label: 'Tous' },
                      ]}
                      value={everyone ? 'all' : 'waiting'}
                      onChange={(next) => {
                        setEveryone(next === 'all');
                        setSearch('');
                      }}
                    />
                  ) : null}
                  {selfScope && !everyone ? null : (
                    <>
                      <label>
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
                      <Select
                        className="ws-order"
                        ariaLabel="Ranger la liste"
                        value={chosenOrder}
                        options={LIST_ORDERS.filter((one) => one !== 'hot' || canOrder).map((one) => ({
                          value: one,
                          label: LIST_ORDER_LABELS[one],
                        }))}
                        onChange={(next) => {
                          setOrder(next);
                          storeListOrder(next);
                        }}
                      />
                    </>
                  )}
                </div>
                <div className="ws-list__rows" role="group" aria-label="Conversations">
                  {isSearching && narrowedLines.length === 0 ? (
                    <p className="ws-none">Aucun fan ne porte ce pseudo dans la liste.</p>
                  ) : null}
                  {selfScope && !everyone && groups.length === 0 ? (
                    <p className="ws-none">Tous tes fans ont leur réponse. « Tous » les montre.</p>
                  ) : null}
                  {groups.map((group) => (
                    <FanGroup
                      key={group.title ?? chosenOrder}
                      title={group.title}
                      lines={group.lines.map(viewOf)}
                      {...(group.title === null ? { shown: isSearching ? Infinity : LIST_SHOWN } : {})}
                      openId={shownId}
                      onOpen={(id) => {
                        setNotice(null);
                        onSelect(id);
                      }}
                    />
                  ))}
                  {hasMore ? (
                    <p className="ws-none">
                      {isSearching
                        ? 'Seules les plus récentes sont affichées : la recherche ne porte que sur elles.'
                        : chosenOrder === 'recent'
                          ? 'Seules les plus récentes sont affichées.'
                          : 'Seules les plus récentes sont affichées : le classement ne porte que sur elles.'}
                    </p>
                  ) : null}
                </div>
              </>
            )}
          </div>
          {shownId === null ? (
            <section className="tr-reader tr-reader--idle" aria-label="Conversation">
              <Empty icon={<Icon name="message" size={20} />} title="Choisis une conversation à gauche." />
            </section>
          ) : open === null ? (
            <section className="tr-reader" aria-label="Conversation">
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
              creatorName={oneList && listedCreators.length > 1 ? nameOfOpen : undefined}
              onNext={
                oneList && nextId !== undefined
                  ? () => {
                      onSelect(nextId);
                    }
                  : undefined
              }
              onClose={() => {
                onSelect(null);
                if (selected !== null) focusLine(selected);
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

/** Two views of one list, side by side: the arrows move between them, as in any radio group. */
function Segments<V extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { readonly value: V; readonly label: string }[];
  value: V;
  onChange: (value: V) => void;
}): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const index = options.findIndex((option) => option.value === value);
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = options[(index + step + options.length) % options.length];
    if (next === undefined) return;
    ref.current?.querySelector<HTMLButtonElement>(`[data-option="${next.value}"]`)?.focus();
    onChange(next.value);
  };

  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    // First paint in place; later changes slide.
    placeSegmentThumb(
      element,
      index,
      options.length,
      placed.current ? (thumbRef.current ?? undefined) : undefined,
    );
    placed.current = true;
  }, [index, options.length]);

  return (
    <div
      className="nv-seg nv-glass nv-glass--thin"
      role="radiogroup"
      aria-label={label}
      ref={ref}
      onKeyDown={onKeyDown}
    >
      <span className="nv-seg__thumb nv-glass nv-glass--thin" ref={thumbRef} aria-hidden="true" />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          className="nv-seg__opt"
          data-option={option.value}
          aria-checked={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          onClick={() => {
            onChange(option.value);
          }}
        >
          {option.label}
        </button>
      ))}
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

/** Where a line stands: a draft held by her emergency stop never says « Réponse prête » (CHAT-07). */
function rowSituation(conversation: ConversationSummary, selfScope: boolean, stopped: boolean): Situation {
  return stopped && conversation.state === 'awaiting_approval'
    ? STOP_SITUATION
    : situationOf(conversation, selfScope);
}

/** The line Aujourd'hui names « Maintenant » first, the others in their order (L03-11). */
function nowFirst<T extends { readonly conversation: ConversationSummary }>(
  lines: readonly T[],
  nowConversation: string | null,
): readonly T[] {
  if (nowConversation === null) return lines;
  const lead = lines.find((line) => line.conversation.id === nowConversation);
  return lead === undefined ? lines : [lead, ...lines.filter((line) => line !== lead)];
}

/**
 * A conversation as a line of the list. In place of his last words, only what his group does not say: his age in doubt,
 * her stop, a send that failed, a pause, or why Lyah stepped back.
 */
function lineView({
  conversation,
  creatorName,
  tint,
  todo,
  situation,
  isNow,
  now,
}: {
  conversation: ConversationSummary;
  creatorName: string;
  tint: number | null;
  todo: CreatorTodo | undefined;
  situation: Situation;
  isNow: boolean;
  now: Date;
}): FanLineView {
  const aged = conversation.ageState !== null || conversation.ageMuted;
  const failed = conversation.state === 'error';
  const reason =
    aged || failed || situation === STOP_SITUATION
      ? situation.label
      : todo !== undefined && !SAID_BY_LINE.has(todo.kind)
        ? todoLabel(todo)
        : conversation.state === 'paused' && !fanWaits(conversation)
          ? situation.label
          : null;
  const waits = fanWaits(conversation);
  const nobody =
    situation.hand === 'yours' &&
    waits &&
    conversation.state !== 'awaiting_approval' &&
    conversation.heldBy !== 'you';
  const minutes =
    conversation.lastInboundAt === null
      ? null
      : Math.max(0, Math.floor((now.getTime() - Date.parse(conversation.lastInboundAt)) / 60_000));
  return {
    key: conversation.id,
    conversationId: conversation.id,
    name: conversation.fanDisplayName.trim() === '' ? 'Fan sans nom' : conversation.fanDisplayName,
    creator: { displayName: creatorName, tint },
    when: isNow ? 'Maintenant' : minutes === null ? '' : duration(minutes),
    tone: isNow
      ? 'strong'
      : failed || (todo !== undefined && toneOf(todo) === 'bad')
        ? 'bad'
        : nobody
          ? 'strong'
          : null,
    reason,
    reasonTone: aged ? (conversation.ageState === 'disputed' ? 'danger' : 'warn') : null,
    words: lastWords(conversation.lastMessage) ?? (minutes === null ? 'Pas encore écrit' : null),
    spentMinor: conversation.standing?.spentMinor ?? 0,
  };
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
