import {
  FAN_WAITING_PER_CREATOR_MAX,
  type ConversationSummary,
  type CreatorId,
  type CreatorSummary,
  type CreatorTodo,
  type FanWaitingItem,
} from '@impera/contracts';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { FANS_ERRORS, fansErrorKind, useWaiting } from './api';
import {
  ANSWER_GROUPS,
  STATE_WORDS,
  answerGroupOf,
  answerOrder,
  shownStates,
  waitOf,
  type AnswerGroup,
  type AnswerView,
} from './model';
import { nameOf, useNow } from './parts';

import { toneOf } from '@/agent/queue';
import { useCreators } from '@/creators/api';
import { creatorsSearch } from '@/creators/search';
import { ViewChoice } from '@/scheduling/ViewChoice';
import {
  FanGroup,
  OutageBan,
  focusLine,
  lastWords,
  waitingTitle,
  type FanLineView,
} from '@/screens/tracking/FanList';
import { Reader } from '@/screens/tracking/Reader';
import { StopNotice, useStops } from '@/screens/tracking/StopNotice';
import { fetchConversations, todosAcrossQuery } from '@/screens/tracking/api';
import { todoLabel } from '@/screens/tracking/reader-model';
import '@/screens/tracking/tracking.css';
import { SEND_TODO, SEND_TONE, STOP_SITUATION, outageZone } from '@/screens/tracking/view';
import { Icon } from '@/shell/Icon';
import { Page, PageHeader } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';
import { Empty, Failure, Skeleton } from '@/shell/states';
import { useBesideList } from '@/shell/useBesideList';

/** The line open beside the list: his conversation, and the creator it belongs to. */
export interface Open {
  readonly creatorId: CreatorId;
  readonly conversationId: string;
}

/** The groups whose fans wait for a person: « Fan suivant » never stops on one Lyah or someone else has. */
const FOR_A_PERSON: ReadonlySet<AnswerGroup> = new Set(['failed', 'unsure', 'ready', 'nobody']);

/** The causes the group of a line already says, or the banner of an outage. */
const SAID_BY_GROUP: ReadonlySet<string> = new Set([
  'awaiting_approval',
  'unanswered',
  'send_failed',
  'llm_unavailable',
]);

/** Everyone who waits, across every creator followed. */
const EVERYONE: AnswerView = { creatorId: null, touched: false };

/** How often the last words of the fans are read again, as « Toutes » does. */
const REFRESH_MS = 30_000;

/**
 * « À répondre » (« ok maquette », 24/12), in place of Suivi for the owner and an active manager: one workspace as tall
 * as the screen. Across every creator they follow, how many wait, then who they are by who takes care of them, who waits
 * longest first in each; his conversation beside the list, the first open already on a computer; his sheet at the end.
 * Read only: one answers in Reveal.
 */
export function AnswerPage({
  nav,
  canAddCreator,
  liftsStop = false,
  opened,
  onOpen,
  view,
  onView,
}: {
  nav: ReactNode;
  canAddCreator: boolean;
  /** The owner lifts an emergency stop; a manager is told to warn him (recette CHAT-07). */
  liftsStop?: boolean;
  /**
   * The line open, when the address holds it (recette 04/12, L07-11), with the way to change it; left out, the page
   * keeps it itself.
   */
  opened?: Open | null;
  onOpen?: (open: Open | null) => void;
  /** What the list is narrowed to, when the address holds it, with the way to change it; else the page keeps it. */
  view?: AnswerView;
  onView?: (view: AnswerView) => void;
}): JSX.Element {
  const waiting = useWaiting();
  const creators = useCreators();
  // Her stop holds every draft of this list too: said above it, as « Toutes » does (recette du 25/12).
  const stops = useStops(creators.data ?? []);
  const now = useNow();
  const [own, setOwn] = useState<Open | null>(null);
  const open = opened === undefined ? own : opened;
  const setOpen = onOpen ?? setOwn;
  const [ownView, setOwnView] = useState<AnswerView>(EVERYONE);
  const { creatorId: only, touched } = view ?? ownView;
  const setView = onView ?? setOwnView;
  const page = waiting.data;
  const items = (page?.items ?? []).filter(
    (item) => (only === null || item.creatorId === only) && (!touched || item.touched),
  );
  const creatorOf = (creatorId: string): Creator =>
    creators.data?.find((one) => one.id === creatorId) ?? { displayName: 'Sa créatrice', tint: null };
  const todos = useQuery(todosAcrossQuery);
  // His last words are those of « Toutes », read creator by creator under the same key: the waiting list itself never
  // carries a message (ADR 0124).
  const conversations = useQueries({
    queries: [...new Set(items.map((item) => item.creatorId))].map((creatorId) => ({
      queryKey: ['conversations', creatorId],
      queryFn: () => fetchConversations(creatorId),
      refetchInterval: REFRESH_MS,
    })),
  });
  const summaries = new Map<string, ConversationSummary>(
    conversations.flatMap((query) => query.data?.items ?? []).map((one) => [one.id, one]),
  );
  const counts = only === null ? page?.counts : page?.perCreator.find((one) => one.creatorId === only);
  const everyone = counts?.unanswered ?? 0;
  const touchedCount = counts?.touched ?? 0;
  const waitingCount = touched ? touchedCount : everyone;
  const listedWaiting = items.filter((item) => item.waitingSince !== null).length;
  const onlyName = only === null ? null : creatorOf(only).displayName;
  const aiOutage = todos.data?.aiOutage ?? null;
  const todoOf = (item: FanWaitingItem): CreatorTodo | undefined =>
    todos.data?.items.find((one) => one.conversationId === item.conversationId);
  const groupOf = (item: FanWaitingItem): AnswerGroup =>
    answerGroupOf(item, now, {
      summary: item.conversationId === null ? undefined : summaries.get(item.conversationId),
      todo: todoOf(item),
      outage: aiOutage !== null,
    });
  const groups = ANSWER_GROUPS.map((group) => ({
    ...group,
    items: answerOrder(
      items.filter((item) => groupOf(item) === group.key),
      touched,
    ),
  })).filter((group) => group.items.length > 0);
  // Beside the list, the first of them is open already: nobody answers him, or he waits longest.
  const beside = useBesideList();
  const first = groups
    .find((group) => group.key !== 'calm')
    ?.items.find((item) => item.conversationId !== null);
  const shown = open ?? (beside && first !== undefined ? openOf(first) : null);
  const shownItem = items.find((item) => item.conversationId === shown?.conversationId);
  const queue = groups
    .filter((group) => FOR_A_PERSON.has(group.key))
    .flatMap((group) => group.items.flatMap((item) => openOf(item) ?? []));
  const at = queue.findIndex((one) => one.conversationId === shown?.conversationId);
  const next = [...queue.slice(at + 1), ...queue.slice(0, Math.max(0, at))][0];

  const viewOf = (item: FanWaitingItem, group: AnswerGroup): FanLineView => {
    const summary = item.conversationId === null ? undefined : summaries.get(item.conversationId);
    const todo = todoOf(item);
    const send = group === 'failed' || group === 'unsure' ? group : null;
    const [state] = shownStates(item.states).shown;
    const stateTone = state === undefined ? null : STATE_WORDS[state].tone;
    const creator = creatorOf(item.creatorId);
    return {
      key: `${item.creatorId}:${item.fanId}`,
      conversationId: item.conversationId,
      name: nameOf(item),
      creator: { displayName: creator.displayName, tint: creator.tint ?? null },
      when: waitOf(item, now).text,
      tone:
        send === 'failed' || (todo !== undefined && toneOf(todo) === 'bad')
          ? 'bad'
          : group === 'nobody' || (group === 'human' && waitOf(item, now).tone === 'bad')
            ? 'strong'
            : null,
      reason:
        state !== undefined
          ? STATE_WORDS[state].label
          : send !== null
            ? SEND_TODO[send]
            : group === 'ready' && stops.isStopped(item.creatorId)
              ? STOP_SITUATION.label
              : item.touched && !touched
                ? 'Phrase touchée'
                : todo !== undefined && !SAID_BY_GROUP.has(todo.kind)
                  ? todoLabel(todo)
                  : null,
      reasonTone:
        state === undefined
          ? send === null
            ? null
            : SEND_TONE[send]
          : stateTone === 'bad'
            ? 'danger'
            : stateTone === 'warn'
              ? 'warn'
              : null,
      words: lastWords(summary?.lastMessage ?? null),
      spentMinor: item.paidEver.eurMinor,
    };
  };

  const list = (
    <div className="tr-side ws-list">
      <div className="ws-list__head">
        <h2 className="nv-h2 ws-list__title nv-num" role="status">
          {page === undefined ? 'Fans qui attendent' : waitingTitle(waitingCount)}
        </h2>
        {onlyName === null ? null : (
          <button
            type="button"
            className="nv-chip ws-only"
            aria-label={`Chez ${onlyName} : voir toutes les créatrices`}
            onClick={() => {
              setView({ creatorId: null, touched });
            }}
          >
            Chez {onlyName}
            <Icon name="close" size={16} />
          </button>
        )}
        {page === undefined || (!touched && touchedCount === 0) ? null : (
          <ViewChoice
            label="Qui montrer"
            options={[
              { id: 'all', label: `Tous ${String(everyone)}` },
              { id: 'touched', label: `Phrase touchée ${String(touchedCount)}` },
            ]}
            value={touched ? 'touched' : 'all'}
            onChange={(id) => {
              setView({ creatorId: only, touched: id === 'touched' });
            }}
          />
        )}
      </div>
      <div className="ws-list__rows">
        {aiOutage === null ? null : (
          <OutageBan
            outage={aiOutage}
            zone={outageZone((creators.data ?? []).map((creator) => creator.timezone))}
          />
        )}
        {waiting.isError && page === undefined ? (
          <p className="ws-none" role="alert">
            {FANS_ERRORS[fansErrorKind(waiting.error)]}
          </p>
        ) : waiting.isPending ? (
          <Skeleton label="Chargement des fans qui attendent…">
            {[0, 1, 2].map((row) => (
              <i key={row} className="nv-skeleton__bar" />
            ))}
          </Skeleton>
        ) : (
          groups.map((group) => (
            <FanGroup
              key={group.key}
              title={group.title}
              lines={group.items.map((item) => viewOf(item, group.key))}
              openId={shown?.conversationId ?? null}
              onOpen={(conversationId) => {
                const item = group.items.find((one) => one.conversationId === conversationId);
                if (item !== undefined) setOpen(openOf(item));
              }}
            />
          ))
        )}
        {page !== undefined && items.length === 0 ? (
          <p className="ws-none">
            {touched
              ? 'Tous ceux qui ont touché une phrase ont leur réponse.'
              : 'Tous ses fans ont leur réponse.'}
          </p>
        ) : null}
        {listedWaiting < waitingCount ? (
          <p className="ws-none">
            {`Les ${String(FAN_WAITING_PER_CREATOR_MAX)} qui attendent depuis le plus longtemps${only === null && (creators.data?.length ?? 0) > 1 ? ' chez chaque créatrice' : ''}. Les autres viennent ensuite.`}
          </p>
        ) : null}
      </div>
    </div>
  );

  return (
    <Page className={open === null ? 'tr-page' : 'tr-page tr-is-reading'}>
      <PageHeader title={screenLabel('/suivi')} tabs={nav} />
      <StopNotice stops={stops} liftsStop={liftsStop} />
      {creators.isSuccess && creators.data.length === 0 ? (
        canAddCreator ? (
          <Empty
            plate
            icon={<Icon name="fans" size={20} />}
            title="Aucune créatrice pour l’instant."
            action={
              <Link to="/creatrices" className="nv-btn nv-btn--soft nv-btn--sm">
                Ajouter une créatrice
              </Link>
            }
          />
        ) : (
          <Empty plate icon={<Icon name="message" size={20} />} title="Rien pour toi pour l’instant.">
            Les fans des créatrices qui te sont confiées arrivent ici.
          </Empty>
        )
      ) : waiting.isError && page === undefined && fansErrorKind(waiting.error) === 'unavailable' ? (
        <Failure
          onRetry={() => {
            void waiting.refetch();
          }}
        />
      ) : page !== undefined && groups.length === 0 && only === null && !touched ? (
        <Empty
          plate
          icon={<Icon name="done" size={20} />}
          title="Tous les fans ont leur réponse."
          action={
            <Link to="/suivi/conversations" className="nv-btn nv-btn--soft nv-btn--sm">
              Voir les conversations
            </Link>
          }
        />
      ) : (
        <div className="tr-layout ws">
          {list}
          {shown === null ? null : (
            <Reader
              key={shown.conversationId}
              creatorId={shown.creatorId}
              conversationId={shown.conversationId}
              canDecide
              backLabel={screenLabel('/suivi')}
              creatorName={
                <Link className="fa-all" to="/creatrices" search={creatorsSearch('fans', shown.creatorId)}>
                  {creatorOf(shown.creatorId).displayName}
                </Link>
              }
              holderName={shownItem?.holderName ?? null}
              onNext={
                next === undefined
                  ? undefined
                  : () => {
                      setOpen(next);
                    }
              }
              onClose={() => {
                setOpen(null);
                focusLine(shown.conversationId);
              }}
            />
          )}
        </div>
      )}
    </Page>
  );
}

const openOf = (item: FanWaitingItem): Open | null =>
  item.conversationId === null ? null : { creatorId: item.creatorId, conversationId: item.conversationId };

type Creator = Pick<CreatorSummary, 'displayName' | 'tint'>;
