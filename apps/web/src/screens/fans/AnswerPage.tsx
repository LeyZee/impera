import type { ConversationSummary, CreatorId, CreatorSummary, FanWaitingItem } from '@impera/contracts';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { FANS_ERRORS, fansErrorKind, useWaiting } from './api';
import {
  ANSWER_GROUPS,
  STATE_WORDS,
  answerGroupOf,
  byUrgency,
  shownStates,
  waitOf,
  type AnswerGroup,
} from './model';
import { nameOf, useNow } from './parts';

import { toneOf } from '@/agent/queue';
import { useCreators } from '@/creators/api';
import { creatorsSearch } from '@/creators/search';
import { FanGroup, focusLine, lastWords, waitingTitle, type FanLineView } from '@/screens/tracking/FanList';
import { Reader } from '@/screens/tracking/Reader';
import { fetchConversations, todosAcrossQuery } from '@/screens/tracking/api';
import { todoLabel } from '@/screens/tracking/reader-model';
import '@/screens/tracking/tracking.css';
import { outageWords, outageZone } from '@/screens/tracking/view';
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
const FOR_A_PERSON: ReadonlySet<AnswerGroup> = new Set(['nobody', 'ready']);

/** The causes the group of a line already says, or the banner of an outage. */
const SAID_BY_GROUP: ReadonlySet<string> = new Set(['awaiting_approval', 'unanswered', 'llm_unavailable']);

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
  opened,
  onOpen,
}: {
  nav: ReactNode;
  canAddCreator: boolean;
  /**
   * The line open, when the address holds it (recette 04/12, L07-11), with the way to change it; left out, the page
   * keeps it itself.
   */
  opened?: Open | null;
  onOpen?: (open: Open | null) => void;
}): JSX.Element {
  const waiting = useWaiting();
  const creators = useCreators();
  const now = useNow();
  const [own, setOwn] = useState<Open | null>(null);
  const open = opened === undefined ? own : opened;
  const setOpen = onOpen ?? setOwn;
  const page = waiting.data;
  const items = byUrgency(page?.items ?? [], now);
  const creatorOf = (creatorId: string): Creator =>
    creators.data?.find((one) => one.id === creatorId) ?? { displayName: 'Sa créatrice', tint: null };
  // Lyah wrote and waits for a yes: these are one click from their answer.
  const todos = useQuery(todosAcrossQuery);
  const ready = new Set(
    (todos.data?.items ?? [])
      .filter((todo) => todo.kind === 'awaiting_approval')
      .map((todo) => todo.conversationId),
  );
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
  const waitingCount = page?.counts.unanswered ?? 0;
  // An answer that did not leave waits for a person, whoever held him.
  const failed = new Set(
    (todos.data?.items ?? [])
      .filter((todo) => todo.kind === 'send_failed')
      .map((todo) => todo.conversationId),
  );
  const groupOf = (item: FanWaitingItem): AnswerGroup =>
    item.conversationId !== null && failed.has(item.conversationId)
      ? 'nobody'
      : answerGroupOf(item, now, ready);
  const groups = ANSWER_GROUPS.map((group) => ({
    ...group,
    items: items.filter((item) => groupOf(item) === group.key),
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
  const aiOutage = todos.data?.aiOutage ?? null;

  const viewOf = (item: FanWaitingItem, group: AnswerGroup): FanLineView => {
    const summary = item.conversationId === null ? undefined : summaries.get(item.conversationId);
    const todo = todos.data?.items.find((one) => one.conversationId === item.conversationId);
    const isFailed = todo?.kind === 'send_failed';
    const [state] = shownStates(item.states).shown;
    const stateTone = state === undefined ? null : STATE_WORDS[state].tone;
    const creator = creatorOf(item.creatorId);
    return {
      key: `${item.creatorId}:${item.fanId}`,
      conversationId: item.conversationId,
      name: nameOf(item),
      creator: { displayName: creator.displayName, tint: creator.tint ?? null },
      when: item.waitingSince === null ? 'Répondu' : waitOf(item, now).text,
      tone:
        isFailed || (todo !== undefined && toneOf(todo) === 'bad')
          ? 'bad'
          : group === 'nobody'
            ? 'strong'
            : null,
      reason:
        state !== undefined
          ? STATE_WORDS[state].label
          : isFailed
            ? 'Pas parti'
            : todo !== undefined && !SAID_BY_GROUP.has(todo.kind)
              ? todoLabel(todo)
              : null,
      reasonTone: stateTone === 'bad' ? 'danger' : stateTone === 'warn' ? 'warn' : null,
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
      </div>
      <div className="ws-list__rows">
        {aiOutage === null ? null : (
          <p className="ws-ban" role="status">
            {outageWords(aiOutage, outageZone((creators.data ?? []).map((creator) => creator.timezone)))}
          </p>
        )}
        {waiting.isError && page === undefined ? (
          fansErrorKind(waiting.error) === 'unavailable' ? (
            <Failure
              inline
              onRetry={() => {
                void waiting.refetch();
              }}
            />
          ) : (
            <p className="ws-none" role="alert">
              {FANS_ERRORS[fansErrorKind(waiting.error)]}
            </p>
          )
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
      </div>
    </div>
  );

  return (
    <Page className={open === null ? 'tr-page' : 'tr-page tr-is-reading'}>
      <PageHeader title={screenLabel('/suivi')} tabs={nav} />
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
      ) : page !== undefined && groups.length === 0 ? (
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
