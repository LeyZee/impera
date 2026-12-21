import type { CreatorSummary, InboxSnooze } from '@impera/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState, type JSX, type ReactNode } from 'react';

import { snooze, snoozesQuery, unsnooze } from './api';
import {
  hidesToday,
  inboxFold,
  inboxGroups,
  inboxLines,
  laterChoices,
  LEVEL_WORDS,
  shownLines,
  type InboxLine,
} from './model';
import './inbox.css';

import { lengthOf } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { MessagesTodo } from '@/screens/dashboard/MessagesTodo';
import { OwnerDecisions } from '@/screens/dashboard/OwnerDecisions';
import { TodoRow, useTodoLines } from '@/screens/dashboard/TodoCard';
import { FansUnread, useFansWaiting } from '@/screens/dashboard/agency/Urgent';
import { dueOf, useOwnerDecisions } from '@/screens/dashboard/owner-decisions';
import { Chevron } from '@/screens/dashboard/parts';

/**
 * « À toi » (ADR 0188, lot 1): one list in place of « Ils t'attendent », « À faire » and « Elle n'a pas encore
 * répondu », by level, urgent first. Nothing at all while nothing waits (the Dashboard then hides the card); a queue of
 * fans that could not be read says so, never « nobody waits ». « Plus tard » on any line but an urgent one.
 */
export function Inbox({
  forOwner,
  reviewsReports,
  opensTracking,
  creators,
  quiet,
}: {
  forOwner: boolean;
  reviewsReports: boolean;
  opensTracking: boolean;
  creators: readonly CreatorSummary[];
  /** The page already says the server is down, above: no second failure here. */
  quiet: boolean;
}): JSX.Element | null {
  const now = useNow();
  const [all, setAll] = useState(false);
  const { items, written } = useTodoLines(forOwner, reviewsReports);
  const waiting = useFansWaiting(opensTracking);
  const { decisions } = useOwnerDecisions(forOwner ? creators : []);
  // A read that fails keeps every line in sight: a line put aside never hides for want of an answer.
  const snoozes = useQuery(snoozesQuery).data ?? [];
  const lines = inboxLines({
    todos: items,
    fans: waiting.fans,
    messages: written.length,
    decisions: {
      count: decisions.length,
      endsSoon: decisions.some((one) => dueOf(one.decision.expiresAt, now).soon),
    },
  });
  const shown = shownLines(lines, snoozes, now);
  const unread = waiting.unread && !quiet;
  const aside = lines.filter((line) => !shown.includes(line));
  // While a line is aside, its foot stays, alone if need be: « Les remettre » before its time (Design, 11/12).
  if (shown.length === 0 && aside.length === 0 && !unread) return null;
  // The one neon of the screen: the first urgent line (Design).
  const neonKey = shown.find((line) => line.level === 'urgent')?.key;

  const { first, more, chores } = inboxFold(shown);
  const line = (one: InboxLine): JSX.Element => (
    <Line
      key={one.key}
      line={one}
      neon={one.key === neonKey}
      canAnswer={forOwner}
      creators={creators}
      messages={written}
    />
  );

  return (
    <div className="inb">
      {unread ? <FansUnread onRetry={waiting.retry} /> : null}
      {inboxGroups(all ? [...first, ...more] : first).map((group) => (
        <section key={group.level} className="inb__group" aria-label={LEVEL_WORDS[group.level].name}>
          <h3 className="nv-eyebrow inb__level" data-level={group.level}>
            <span className="inb__level-dot" aria-hidden="true" />
            {LEVEL_WORDS[group.level].name}
            {LEVEL_WORDS[group.level].hint === null ? null : (
              <span className="inb__hint">{LEVEL_WORDS[group.level].hint}</span>
            )}
          </h3>
          <ul className="db-todo__list inb__list">{group.lines.map(line)}</ul>
        </section>
      ))}
      {more.length === 0 ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm inb__more"
          aria-expanded={all}
          onClick={() => {
            setAll((was) => !was);
          }}
        >
          {!all && hidesToday(more) ? <TodayDot /> : null}
          {all ? 'Voir moins' : more.length === 1 ? 'Voir l’autre' : `Voir les ${String(more.length)} autres`}
        </button>
      )}
      {chores.length === 0 ? null : (
        <details className="nv-disclosure inb__chores">
          <summary>
            {hidesToday(chores) ? <TodayDot /> : null}
            <span className="nv-disclosure__title">Administratif</span>
            <span className="nv-disclosure__sum nv-num">{chores.length}</span>
          </summary>
          <div className="nv-disclosure__body">
            <ul className="db-todo__list inb__list">{chores.map(line)}</ul>
          </div>
        </details>
      )}
      {aside.length === 0 ? null : <Aside lines={aside} snoozes={snoozes} />}
    </div>
  );
}

/** What a closed fold hides is due today: said by the dot of « Aujourd'hui », and named to a screen reader. */
function TodayDot(): JSX.Element {
  return <span className="inb__level-dot inb__due" role="img" aria-label="Avant ce soir" />;
}

const TONE = { urgent: 'danger', today: 'warn', later: 'neutral' } as const;

function Line({
  line,
  neon,
  canAnswer,
  creators,
  messages,
}: {
  line: InboxLine;
  neon: boolean;
  canAnswer: boolean;
  creators: readonly CreatorSummary[];
  messages: Parameters<typeof MessagesTodo>[0]['messages'];
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [later, setLater] = useState(false);
  const navigate = useNavigate();
  const toggle = (): void => {
    setOpen((was) => !was);
  };

  let row: ReactNode;
  let inside: ReactNode = null;
  switch (line.kind) {
    case 'todo':
      row = <TodoRow item={line.item} />;
      break;
    case 'fans':
      row = (
        <Row
          // The words of Messages (« 10 sans personne »): the menu's count is every fan without an answer, this line
          // only those nobody answers (recette finale 12/12, RF-02).
          title={
            line.count === 1
              ? 'Un fan sans personne pour lui répondre'
              : `${String(line.count)} fans sans personne pour leur répondre`
          }
          detail={`Le plus ancien depuis ${lengthOf(line.oldest.waitingMinutes * 60_000)} · ${line.oldest.creatorName}`}
          onClick={() => void navigate({ to: '/suivi' })}
        />
      );
      break;
    case 'grave-fan':
      row = (
        <Row
          title={line.todo.title}
          detail={`${line.todo.creatorName} · ${line.todo.why} · depuis ${lengthOf(line.todo.waitingMinutes * 60_000)}`}
          onClick={() =>
            void navigate({
              to: '/suivi',
              search: { conversation: line.todo.conversationId, creatrice: line.todo.creatorId },
            })
          }
        />
      );
      break;
    case 'messages':
      row = (
        <Row
          title={
            line.count === 1
              ? 'Une créatrice t’a écrit'
              : `Tes créatrices t’ont écrit ${String(line.count)} fois`
          }
          detail={canAnswer ? 'Réponds ici' : 'À lire ici'}
          open={open}
          onClick={toggle}
        />
      );
      inside = <MessagesTodo messages={messages} canAnswer={canAnswer} titled={false} />;
      break;
    case 'decisions':
      row = (
        <Row
          title={
            line.count === 1 ? '1 question sans réponse' : `${String(line.count)} questions sans réponse`
          }
          detail="Tes créatrices n’ont pas encore répondu"
          open={open}
          onClick={toggle}
        />
      );
      inside = <OwnerDecisions creators={creators} showWho at="inbox" />;
      break;
  }

  return (
    <li className="db-todo__item inb__item" data-tone={TONE[line.level]} data-neon={neon || undefined}>
      <div className="inb__line">
        {row}
        {line.level === 'urgent' ? null : (
          <button
            type="button"
            className="nv-btn nv-btn--plain nv-btn--sm inb__later"
            aria-expanded={later}
            onClick={() => {
              setLater((was) => !was);
            }}
          >
            Plus tard
          </button>
        )}
      </div>
      {later ? (
        <LaterChoices
          lineKey={line.key}
          onDone={() => {
            setLater(false);
          }}
        />
      ) : null}
      {open && inside !== null ? <div className="inb__inside">{inside}</div> : null}
    </li>
  );
}

/** A line that is not a link of « À faire »: the same row, a button. */
function Row({
  title,
  detail,
  open,
  onClick,
}: {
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
      <span className="db-todo__dot" aria-hidden="true" />
      <span className="db-todo__body">
        <span className="db-todo__text nv-num">{title}</span>
        <span className="db-todo__detail">{detail}</span>
      </span>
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
