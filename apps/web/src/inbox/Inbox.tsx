import type { CreatorSummary, InboxSnooze } from '@impera/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { snooze, snoozesQuery, unsnooze } from './api';
import {
  foldWords,
  inboxFold,
  inboxLines,
  laterChoices,
  LEVEL_WORDS,
  shownLines,
  waitedOf,
  type InboxLine,
} from './model';
import './inbox.css';

import { creatorsOverviewQuery } from '@/creators/overview/api';
import { useNow } from '@/scheduling/useNow';
import { MessagesTodo } from '@/screens/dashboard/MessagesTodo';
import { OwnerDecisions } from '@/screens/dashboard/OwnerDecisions';
import { TodoGesture, TodoRow, useTodoLines } from '@/screens/dashboard/TodoCard';
import { FansUnread, useFansWaiting } from '@/screens/dashboard/agency/Urgent';
import { dueOf, useOwnerDecisions } from '@/screens/dashboard/owner-decisions';
import { Chevron } from '@/screens/dashboard/parts';
import { useWaiting } from '@/screens/fans/api';
import { Icon } from '@/shell/Icon';

/**
 * « À toi » (ADR 0188, lot 1): one list in place of « Ils t'attendent », « À faire » and « Elle n'a pas encore
 * répondu », the first thing to do in large with its one gesture, every urgent one in sight, the rest folded (« ok
 * maquette », Charles 23/12). A queue of fans that could not be read says so, never « nobody waits ».
 * « Plus tard » on any line but an urgent one.
 */
export function Inbox({
  forOwner,
  reviewsReports,
  opensTracking,
  creators,
  quiet,
  led = null,
}: {
  forOwner: boolean;
  reviewsReports: boolean;
  opensTracking: boolean;
  creators: readonly CreatorSummary[];
  /** The page already says the server is down, above: no second failure here. */
  quiet: boolean;
  /**
   * What the morning's point already asks for, just above: nothing is in large here then. `fans` when it reaches every
   * waiting fan, and they are not said twice; `other` when it asks for something else, or for one creator's fans while
   * others wait. Every urgent line left stays in sight.
   */
  led?: 'fans' | 'other' | null;
}): JSX.Element | null {
  const now = useNow();
  const [all, setAll] = useState(false);
  const { items, written } = useTodoLines(forOwner, reviewsReports);
  const waiting = useFansWaiting(opensTracking);
  const queue = useWaiting(opensTracking);
  const modes = useQuery({ ...creatorsOverviewQuery, enabled: opensTracking });
  const { decisions } = useOwnerDecisions(forOwner ? creators : []);
  // A read that fails keeps every line in sight: a line put aside never hides for want of an answer.
  const snoozes = useQuery(snoozesQuery).data ?? [];
  const lines = inboxLines({
    todos: items,
    fans: waiting.fans,
    unanswered: queue.data ?? null,
    stopped:
      modes.data === undefined
        ? null
        : new Set(modes.data.filter((one) => one.mode === 'stop').map((one) => one.creatorId)),
    creators,
    now,
    messages: written.length,
    decisions: {
      count: decisions.length,
      endsSoon: decisions.some((one) => dueOf(one.decision.expiresAt, now).soon),
    },
  });
  const shown = shownLines(lines, snoozes, now).filter((line) => led !== 'fans' || line.kind !== 'fans');
  // « À traiter » alone leaves out the fans a person holds: with nobody in it, a failed count is « not read » too.
  const uncounted = [queue, modes].some((read) => read.isError && read.data === undefined);
  const unread = !quiet && (waiting.unread || (uncounted && !lines.some((line) => line.kind === 'fans')));
  // On Arrêt her fans have no line here, yet they wait: the menu counts them, so « nobody » is never said over them.
  const nobody = waiting.read && modes.data !== undefined && queue.data?.counts.unanswered === 0;
  const retry = (): void => {
    waiting.retry();
    void queue.refetch();
    void modes.refetch();
  };
  const aside = lines.filter((line) => line.level !== 'urgent' && !shown.includes(line));
  // While a line is aside, its foot stays, alone if need be: « Les remettre » before its time (Design, 11/12).
  if (shown.length === 0 && aside.length === 0 && !unread)
    // Said of the fans alone, and only once every read of them is in: another list still loading is never « nothing ».
    return nobody && !quiet && led === null ? (
      <Plate level={null}>
        <p className="inb__lead-title">Aucun fan ne t’attend</p>
      </Plate>
    ) : null;

  const { lead, urgent, more, chores } = inboxFold(shown, led !== null);
  const folded = [...more, ...chores];
  const line = (one: InboxLine): JSX.Element => (
    <Line key={one.key} line={one} canAnswer={forOwner} creators={creators} messages={written} />
  );

  return (
    <Plate level={lead?.level ?? null}>
      {unread ? <FansUnread onRetry={retry} /> : null}
      {lead === null ? null : (
        <Line key={lead.key} line={lead} canAnswer={forOwner} creators={creators} messages={written} lead />
      )}
      {urgent.length === 0 ? null : (
        <ul className="db-todo__list db-todo__list--narrow">{urgent.map(line)}</ul>
      )}
      {folded.length === 0 ? null : (
        <div className="inb__fold" data-open={all}>
          <button
            type="button"
            className="inb__more"
            aria-expanded={all}
            onClick={() => {
              setAll((was) => !was);
            }}
          >
            <span className="nv-num">
              {all ? 'Replier' : foldWords(folded, lead === null && urgent.length === 0)}
            </span>
            <Icon name="expand" />
          </button>
          {all ? (
            <>
              {more.length === 0 ? null : (
                <ul className="db-todo__list db-todo__list--narrow">{more.map(line)}</ul>
              )}
              {chores.length === 0 ? null : (
                <>
                  <h3 className="nv-eyebrow inb__chores">Administratif</h3>
                  <ul className="db-todo__list db-todo__list--narrow">{chores.map(line)}</ul>
                </>
              )}
            </>
          ) : null}
        </div>
      )}
      {aside.length === 0 ? null : <Aside lines={aside} snoozes={snoozes} />}
    </Plate>
  );
}

/** The card, its title, and the level of the first thing to do said once beside it. */
function Plate({ level, children }: { level: InboxLine['level'] | null; children: ReactNode }): JSX.Element {
  const word = level === null ? null : LEVEL_WORDS[level].word;
  return (
    <section className="nv-plate inb" aria-labelledby="inb-title">
      <header className="inb__head">
        <h2 className="nv-h3" id="inb-title">
          À toi
        </h2>
        {word === null ? null : (
          <span className="inb__when" data-level={level}>
            {word}
          </span>
        )}
      </header>
      {children}
    </section>
  );
}

const TONE = { urgent: 'danger', today: 'warn', later: 'neutral' } as const;

function Line({
  line,
  canAnswer,
  creators,
  messages,
  lead = false,
}: {
  line: InboxLine;
  canAnswer: boolean;
  creators: readonly CreatorSummary[];
  messages: Parameters<typeof MessagesTodo>[0]['messages'];
  /** The first thing to do: in large, its gesture a button. */
  lead?: boolean;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [later, setLater] = useState(false);
  const navigate = useNavigate();
  const toggle = (): void => {
    setOpen((was) => !was);
  };

  const { word, hint } = LEVEL_WORDS[line.level];
  const badge =
    word === null ? null : (
      <span className="inb__when" data-level={line.level}>
        {word}
      </span>
    );
  const said = wordsOf(line, canAnswer);
  const inside =
    line.kind === 'messages' ? (
      <MessagesTodo messages={messages} canAnswer={canAnswer} titled={false} />
    ) : line.kind === 'decisions' ? (
      <OwnerDecisions creators={creators} showWho at="inbox" />
    ) : null;
  const act = (): void => {
    if (line.kind === 'fans') void navigate({ to: '/suivi' });
    else if (line.kind === 'grave-fan')
      void navigate({
        to: '/suivi',
        search: { conversation: line.todo.conversationId, creatrice: line.todo.creatorId },
      });
    else toggle();
  };
  const aside =
    line.level === 'urgent' ? null : (
      <button
        type="button"
        className="nv-iconbtn inb__later"
        aria-label="Plus tard"
        title="Plus tard"
        aria-expanded={later}
        onClick={() => {
          setLater((was) => !was);
        }}
      >
        <Icon name="waiting" />
      </button>
    );
  const under = (
    <>
      {later ? (
        <LaterChoices
          lineKey={line.key}
          onDone={() => {
            setLater(false);
          }}
        />
      ) : null}
      {open && inside !== null ? <div className="inb__inside">{inside}</div> : null}
    </>
  );
  if (lead)
    return (
      <div className="inb__lead">
        <div className="inb__lead-row">
          <div className="inb__lead-words">
            <p className="inb__lead-title nv-num">{said.title}</p>
            {said.detail === null ? null : <p className="inb__lead-detail">{said.detail}</p>}
          </div>
          {aside}
          {line.kind === 'todo' ? (
            <TodoGesture item={line.item} />
          ) : (
            <button
              type="button"
              className="nv-btn nv-btn--neon inb__lead-act"
              {...(inside === null ? {} : { 'aria-expanded': open })}
              onClick={act}
            >
              {said.gesture}
              {inside === null ? <Icon name="next" /> : null}
            </button>
          )}
        </div>
        {under}
      </div>
    );
  return (
    <li className="db-todo__item inb__item" data-tone={TONE[line.level]}>
      <div className="inb__line" data-later={line.level === 'urgent' ? undefined : ''}>
        {line.kind === 'todo' ? (
          <TodoRow item={line.item} hint={hint} badge={badge} />
        ) : (
          <Row
            badge={badge}
            title={said.title}
            detail={said.detail ?? ''}
            {...(inside === null ? {} : { open })}
            onClick={act}
          />
        )}
        {aside}
      </div>
      {under}
    </li>
  );
}

interface LineWords {
  readonly title: string;
  readonly detail: string | null;
  /** The button's words when the line leads the card. */
  readonly gesture: string;
}

/** What a line says: its title, one detail, and the gesture that settles it. */
function wordsOf(line: InboxLine, canAnswer: boolean): LineWords {
  switch (line.kind) {
    case 'todo':
      return {
        title: line.item.title,
        detail: line.item.detail[0] ?? LEVEL_WORDS[line.level].hint,
        gesture: line.item.where,
      };
    case 'fans':
      return {
        title: line.count === 1 ? 'Réponds à un fan' : `Réponds à ${String(line.count)} fans`,
        detail: `${line.count === 1 ? 'Il' : 'Le premier'} attend chez ${line.oldest.creatorName} depuis ${waitedOf(line.oldest.waitingMinutes)}`,
        gesture: 'Ouvrir les messages',
      };
    case 'grave-fan':
      return {
        title: line.todo.title,
        detail: `${line.todo.creatorName} · ${line.todo.why} · depuis ${waitedOf(line.todo.waitingMinutes)}`,
        gesture: 'Voir la conversation',
      };
    case 'messages':
      return {
        title:
          line.count === 1
            ? 'Une créatrice t’a écrit'
            : `Tes créatrices t’ont écrit ${String(line.count)} fois`,
        detail: canAnswer ? 'Réponds ici' : 'À lire ici',
        gesture: canAnswer ? 'Répondre' : 'Lire',
      };
    case 'decisions':
      return {
        title: line.count === 1 ? '1 question sans réponse' : `${String(line.count)} questions sans réponse`,
        detail: 'Tes créatrices n’ont pas encore répondu',
        gesture: 'Voir les questions',
      };
  }
}

/** A line that is not a link of « À faire »: the same row, a button. */
function Row({
  badge,
  title,
  detail,
  open,
  onClick,
}: {
  badge: ReactNode;
  title: string;
  detail: string;
  open?: boolean;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      type="button"
      className="db-todo__row db-todo__row--link inb__row"
      {...(open === undefined ? {} : { 'aria-expanded': open })}
      onClick={onClick}
    >
      <span className="db-todo__body">
        <span className="db-todo__text nv-num">{title}</span>
        <span className="db-todo__detail">{detail}</span>
      </span>
      {badge}
      <Chevron className={open === true ? 'db-todo__go inb__go inb__go--open' : 'db-todo__go inb__go'} />
    </button>
  );
}

/** « Revient » and its choices, three days at most (ADR 0188 § 4); the server keeps it on every screen. */
function LaterChoices({ lineKey, onDone }: { lineKey: string; onDone: () => void }): JSX.Element {
  const client = useQueryClient();
  const now = useNow();
  const [failed, setFailed] = useState(false);
  const put = async (until: Date): Promise<void> => {
    setFailed(false);
    try {
      await snooze(lineKey, until);
      client.setQueryData(snoozesQuery.queryKey, (was: readonly InboxSnooze[] | undefined) => [
        ...(was ?? []).filter((one) => one.key !== lineKey),
        { key: lineKey, until: until.toISOString() },
      ]);
      onDone();
    } catch {
      setFailed(true);
    } finally {
      void client.invalidateQueries({ queryKey: snoozesQuery.queryKey });
    }
  };
  return (
    <div className="inb__menu">
      <span>Revient</span>
      <div className="inb__choices" role="group" aria-label="Quand">
        {laterChoices(now).map((choice) => (
          <button
            key={choice.label}
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            onClick={() => void put(choice.until)}
          >
            {choice.label}
          </button>
        ))}
      </div>
      {failed ? <span className="inb__fail">Pas mis de côté. Réessaie.</span> : null}
    </div>
  );
}

/** What the reader put aside, said once at the foot, and brought back in one tap. */
function Aside({
  lines,
  snoozes,
}: {
  lines: readonly InboxLine[];
  snoozes: readonly InboxSnooze[];
}): JSX.Element {
  const client = useQueryClient();
  const keys = new Set(lines.map((line) => line.key));
  const back = async (): Promise<void> => {
    await Promise.allSettled(snoozes.filter((one) => keys.has(one.key)).map((one) => unsnooze(one.key)));
    void client.invalidateQueries({ queryKey: snoozesQuery.queryKey });
  };
  return (
    <p className="inb__aside">
      {lines.length === 1 ? '1 mise de côté' : `${String(lines.length)} mises de côté`}
      <button type="button" className="nv-btn nv-btn--plain nv-btn--sm" onClick={() => void back()}>
        Les remettre
      </button>
    </p>
  );
}
