import {
  FAN_WAITING_PER_CREATOR_MAX,
  type CreatorId,
  type CreatorSummary,
  type FanWaitingItem,
} from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { FANS_ERRORS, fansErrorKind, useWaiting } from './api';
import './fans.css';
import './answer-page.css';
import {
  ANSWER_GROUPS,
  STATE_WORDS,
  answerGroupOf,
  byUrgency,
  capsuleOf,
  countLine,
  lockWhy,
  sharedOut,
  shownStates,
  waitOf,
  whoLine,
  type AnswerView,
} from './model';
import { AiCapsule, CutIslands, nameOf, useAiSwitch, useNow } from './parts';

import { useCreators } from '@/creators/api';
import { creatorsSearch } from '@/creators/search';
import { ViewChoice } from '@/scheduling/ViewChoice';
import { Reader } from '@/screens/tracking/Reader';
import { todosAcrossQuery } from '@/screens/tracking/api';
import '@/screens/tracking/tracking.css';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { Answer, Shares } from '@/shell/answer/Answer';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { screenLabel } from '@/shell/nav';
import { Empty, Failure, Skeleton } from '@/shell/states';
import { useBesideList } from '@/shell/useBesideList';

/** The line open beside the list: his conversation, and the creator it belongs to. */
export interface Open {
  readonly creatorId: CreatorId;
  readonly conversationId: string;
}

/**
 * « À répondre » (écran des fans, maquette validée le 27/11), in place of Suivi for the owner and an active manager:
 * across every creator they follow, how many wait, then who they are by who takes care of them, who waits longest first
 * in each. A line opens his conversation beside the list, with Lyah's switch and a link to all her fans; on a computer
 * the first is open already. Read only: one answers in Reveal.
 */
export function AnswerPage({
  nav,
  canAddCreator,
  opened,
  onOpen,
  view,
  onView,
}: {
  nav: ReactNode;
  canAddCreator: boolean;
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
  const now = useNow();
  const { cuts, failure, switchAi, undo } = useAiSwitch();
  const [own, setOwn] = useState<Open | null>(null);
  const open = opened === undefined ? own : opened;
  const setOpen = onOpen ?? setOwn;
  const [ownView, setOwnView] = useState<AnswerView>(EVERYONE);
  const { creatorId: only, touched } = view ?? ownView;
  const setView = onView ?? setOwnView;
  const page = waiting.data;
  const items = byUrgency(
    (page?.items ?? []).filter(
      (item) => (only === null || item.creatorId === only) && (!touched || item.touched),
    ),
    now,
  );
  const creatorOf = (creatorId: string): Creator =>
    creators.data?.find((one) => one.id === creatorId) ?? { displayName: 'Sa créatrice', tint: null };
  // Lyah wrote and waits for a yes: these are one click from their answer.
  const todos = useQuery(todosAcrossQuery);
  const ready = new Set(
    (todos.data?.items ?? [])
      .filter((todo) => todo.kind === 'awaiting_approval')
      .map((todo) => todo.conversationId),
  );
  const counts = only === null ? page?.counts : page?.perCreator.find((one) => one.creatorId === only);
  const everyone = counts?.unanswered ?? 0;
  const touchedCount = counts?.touched ?? 0;
  const waitingCount = touched ? touchedCount : everyone;
  const listedWaiting = items.filter((item) => item.waitingSince !== null).length;
  const onlyName = only === null ? null : creatorOf(only).displayName;
  // Whose they are, when they are all hers and the screen does not say it yet.
  const [oneOf, ...others] = new Set(items.map((item) => item.creatorId));
  const allHers =
    onlyName === null && (creators.data?.length ?? 0) > 1 && oneOf !== undefined && others.length === 0
      ? creatorOf(oneOf).displayName
      : null;
  const groups = ANSWER_GROUPS.map((group) => ({
    ...group,
    items: items.filter((item) => answerGroupOf(item, now, ready) === group.key),
  })).filter((group) => group.items.length > 0);
  // Beside the list, the first of them is open already: nobody answers him, or he waits longest.
  const beside = useBesideList();
  const first = groups
    .find((group) => group.key !== 'calm')
    ?.items.find((item) => item.conversationId !== null);
  const shown =
    open ??
    (beside && first !== undefined && first.conversationId !== null
      ? { creatorId: first.creatorId, conversationId: first.conversationId }
      : null);
  const shownItem = items.find((item) => item.conversationId === shown?.conversationId);

  const list = (
    <Panel className="fa-panel ans-list">
      {page === undefined || (only === null && !touched && touchedCount === 0) ? null : (
        <div className="ans-bar">
          {onlyName === null ? null : (
            <button
              type="button"
              className="nv-chip"
              aria-label={`Chez ${onlyName} : voir toutes les créatrices`}
              onClick={() => {
                setView({ creatorId: null, touched });
              }}
            >
              Chez {onlyName}
              <Icon name="close" size={16} />
            </button>
          )}
          {!touched && touchedCount === 0 ? null : (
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
      )}
      {failure === null ? null : (
        <p className="fa-failure" role="alert">
          {failure}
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
          <p className="fa-empty" role="alert">
            {FANS_ERRORS[fansErrorKind(waiting.error)]}
          </p>
        )
      ) : waiting.isPending ? (
        <Skeleton className="fa-skeleton">
          {[0, 1, 2].map((row) => (
            <i key={row} className="nv-skeleton__bar fa-skeleton__row" />
          ))}
        </Skeleton>
      ) : (
        groups.map((group) => (
          <Group
            key={group.key}
            title={group.title}
            bare={touched}
            onlyName={onlyName}
            says={group.says}
            urgent={group.key === 'nobody'}
            items={group.items}
            now={now}
            creatorOf={creatorOf}
            openId={shown?.conversationId ?? null}
            onOpen={(item) => {
              if (item.conversationId !== null)
                setOpen({ creatorId: item.creatorId, conversationId: item.conversationId });
            }}
          />
        ))
      )}
      {page !== undefined && items.length === 0 ? (
        <p className="fa-empty">
          {touched
            ? 'Tous ceux qui ont touché une phrase ont leur réponse.'
            : 'Tous ses fans ont leur réponse.'}
        </p>
      ) : null}
      {listedWaiting < waitingCount ? (
        <p className="ans-bound">
          {`Les ${String(FAN_WAITING_PER_CREATOR_MAX)} qui attendent depuis le plus longtemps${only === null && (creators.data?.length ?? 0) > 1 ? ' chez chaque créatrice' : ''}. Les autres viennent ensuite.`}
        </p>
      ) : null}
    </Panel>
  );

  return (
    <Page className={open === null ? 'ans-page' : 'ans-page ans-page--reading tr-is-reading'}>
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
        <>
          {page === undefined ? null : (
            <div className="ans-top">
              <Answer
                role="status"
                label={
                  // Nobody among those who touched a phrase is not nobody: the others may still wait.
                  `${touched ? 'Ont touché une phrase et attendent' : waitingCount === 0 ? 'Personne n’attend' : 'Attendent une réponse'}${onlyName === null ? '' : ` chez ${onlyName}`}`
                }
                value={countLine(waitingCount)}
                beside={
                  touched ? undefined : (
                    <Shares
                      label="Qui s’en occupe"
                      told={(fans) => `${String(fans)} ${fans === 1 ? 'fan' : 'fans'}`}
                      parts={groups
                        .filter((group) => group.key !== 'calm')
                        .map((group) => ({
                          key: group.key,
                          label: group.title,
                          value: group.items.length,
                          // Alone, her violet is whole; quieter only beside the answers that are ready.
                          colour:
                            group.key === 'lyah' && !groups.some((one) => one.key === 'ready')
                              ? 'var(--nv-mean-lyah)'
                              : group.colour,
                        }))}
                    />
                  )
                }
              >
                {!touched || waitingCount === 0
                  ? null
                  : allHers === null
                    ? 'Le plus long d’abord'
                    : `Tous chez ${allHers}, le plus long d’abord`}
              </Answer>
            </div>
          )}
          <div className="tr-layout ans-layout">
            <div className="tr-side fa-side">{list}</div>
            {shown === null ? null : (
              <Reader
                key={shown.conversationId}
                creatorId={shown.creatorId}
                conversationId={shown.conversationId}
                canDecide
                backLabel={screenLabel('/suivi')}
                creatorLink={
                  <Link className="fa-all" to="/creatrices" search={creatorsSearch('fans', shown.creatorId)}>
                    chez {creatorOf(shown.creatorId).displayName}, tous ses fans
                  </Link>
                }
                aiSwitch={
                  shownItem === undefined ? undefined : (
                    <span className="ans-ai">
                      Lyah
                      <AiCapsule
                        capsule={capsuleOf(shownItem)}
                        name={nameOf(shownItem)}
                        why={lockWhy(shownItem)}
                        onSwitch={(to) => void switchAi(shownItem.creatorId, shownItem, to)}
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
        </>
      )}
      <CutIslands cuts={cuts} onUndo={(conversationId) => void undo(conversationId)} />
    </Page>
  );
}

type Creator = Pick<CreatorSummary, 'displayName' | 'tint'>;

/** The lines a group shows before « Voir les N autres ». */
const GROUP_SHOWN = 5;

/** Everyone who waits, across every creator followed. */
const EVERYONE: AnswerView = { creatorId: null, touched: false };

/** Those a same hand takes care of: the most pressing first, the rest behind one line. */
function Group({
  title,
  bare,
  onlyName,
  says,
  urgent,
  items,
  now,
  creatorOf,
  openId,
  onOpen,
}: {
  title: string;
  /** The screen already says who they are: no title, nor what they wait for, on each line. */
  bare: boolean;
  /** The creator the page is narrowed to, named above. */
  onlyName: string | null;
  says: string;
  urgent: boolean;
  items: readonly FanWaitingItem[];
  now: Date;
  creatorOf: (creatorId: string) => Creator;
  openId: string | null;
  onOpen: (item: FanWaitingItem) => void;
}): JSX.Element {
  const [all, setAll] = useState(false);
  const hers = new Set(items.map((item) => item.creatorId));
  // One creator for all of them, which the title or the page says once.
  const one = hers.size === 1;
  const shared = sharedOut(items, (creatorId) => creatorOf(creatorId).displayName, onlyName !== null);
  // One more is shown rather than hidden alone; the one open is never behind the fold.
  const openAt = items.findIndex((item) => item.conversationId !== null && item.conversationId === openId);
  const whole = all || items.length <= GROUP_SHOWN + 1 || openAt >= GROUP_SHOWN;
  const lines = whole ? items : items.slice(0, GROUP_SHOWN);
  return (
    <section className="ans-group" aria-label={title}>
      {bare ? null : (
        <h2 className="nv-eyebrow ans-group__title">
          <b>{title}</b>
          <span
            className={`ans-group__count nv-num${hers.size > 1 && shared.includes(',') ? ' ans-group__count--long' : ''}`}
          >
            {shared}
          </span>
        </h2>
      )}
      <ul className="nv-list ans-rows">
        {lines.map((item) => {
          const creator = creatorOf(item.creatorId);
          const wait = waitOf(item, now);
          const isOpen = item.conversationId !== null && item.conversationId === openId;
          const { shown } = shownStates(item.states);
          const under =
            shown.map((state) => STATE_WORDS[state].label).join(', ') ||
            whoShort(item, now, one ? null : creator);
          const row = (
            <>
              <Avatar kind="creator" name={creator.displayName} tint={creator.tint ?? null} size={32} />
              <span className="nv-convo__main">
                <span className="nv-convo__name ans-row__name">{nameOf(item)}</span>
                {under === '' ? null : <span className="nv-convo__preview">{under}</span>}
              </span>
              <span className="nv-convo__side ans-row__side">
                <b className={urgent ? 'nv-num ans-row__wait ans-row__wait--bad' : 'nv-num ans-row__wait'}>
                  {item.waitingSince === null ? 'Répondu' : wait.text}
                </b>
                {item.waitingSince === null || bare ? null : (
                  <span className="ans-row__says">{item.touched ? 'phrase touchée' : says}</span>
                )}
              </span>
            </>
          );
          return (
            <li key={`${item.creatorId}:${item.fanId}`}>
              {item.conversationId === null ? (
                <div className="nv-convo ans-row">{row}</div>
              ) : (
                <button
                  type="button"
                  className="nv-convo tr-row tr-row--open ans-row"
                  aria-label={`${nameOf(item)} : ouvrir sa conversation`}
                  aria-current={isOpen ? 'true' : undefined}
                  onClick={() => {
                    onOpen(item);
                  }}
                >
                  {row}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {whole ? null : (
        <button
          type="button"
          className="ans-more"
          onClick={() => {
            setAll(true);
          }}
        >
          Voir les {items.length - lines.length} autres
          <Icon name="expand" />
        </button>
      )}
    </section>
  );
}

/** Under his name: whose fan he is, unless the title of his group says it (`creator` null), and who holds him when it is worth a word. */
function whoShort(item: FanWaitingItem, now: Date, creator: Creator | null): string {
  const held = item.holder === 'human' && item.hold?.by === 'member' ? whoLine(item, now).text : null;
  const hers = creator === null ? null : `chez ${creator.displayName}`;
  return [hers, held].filter((part) => part !== null).join(', ');
}
