import {
  asQuestion,
  findHer,
  herLimitLines,
  herSaidFacts,
  herSheetGroups,
  ofName,
  QUESTION_MAX,
  sheetLineOf,
  type ConversationId,
  type CreatorId,
  type HerFactGroup,
  type TeamQuestion,
} from '@impera/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';

import { KeepIt } from '../KeepIt';
import { askHer, readTeamAgain, tellSaid, useTeamQuestions, withdrawQuestion } from '../api';
import { TicketForm, type FanLine } from '../ticket/TicketForm';
import { TicketRows } from '../ticket/TicketRows';
import { ticketHeading, TicketView } from '../ticket/TicketView';
import { useTickets } from '../ticket/api';
import { agoWords, failureWords, momentWords, quoted, whenRead } from '../words';

import { CopyHerAnswer } from './CopyHerAnswer';
import { CopyWords } from './CopyWords';
import { EachLine, FactLine } from './FactLine';
import '../ask-her.css';

import { useGrowingArea } from '@/lib/growing-area';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { useChatterPersona } from '@/screens/today/her/api';
import { useCreatorLimits } from '@/screens/today/her-limits/api';
import { Icon } from '@/shell/Icon';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

type View =
  | { readonly at: 'home' }
  | { readonly at: 'ask'; readonly text: string; readonly sheetSays: string | null }
  | { readonly at: 'question'; readonly id: string }
  /** « Pour lui seul »: the ticket being filled, then one that is sent. */
  | { readonly at: 'ticket' }
  | { readonly at: 'order'; readonly id: string };

const HOME: View = { at: 'home' };
const NONE: readonly FanLine[] = [];

/**
 * « Demander à la modèle » (ADR 0210; maquette validée par Charles le 24/12), beside the conversation, in the place of
 * the fan's sheet. What is known of her comes first: the question goes to her only when nothing answers it.
 */
export function AskHerDrawer({
  creatorId,
  creatorName,
  conversationId,
  lastFanLine = null,
  fanLines = NONE,
  opened = null,
  openedTicket = null,
  takesFocus = false,
  onClose,
}: {
  creatorId: CreatorId;
  creatorName: string;
  /** `null` from « Aujourd'hui »: no fan in particular. */
  conversationId: ConversationId | null;
  /** What the fan wrote last, when he asks something: searched in one touch. */
  lastFanLine?: string | null;
  /** His last messages, joined to a ticket. */
  fanLines?: readonly FanLine[];
  /** The question it opens on. */
  opened?: string | null;
  /** The ticket it opens on. */
  openedTicket?: string | null;
  /** Opened in the page rather than in a dialog: it takes the focus itself. */
  takesFocus?: boolean;
  onClose: () => void;
}): JSX.Element {
  const [view, setView] = useState<View>(
    openedTicket !== null
      ? { at: 'order', id: openedTicket }
      : opened === null
        ? HOME
        : { at: 'question', id: opened },
  );
  const [query, setQuery] = useState('');
  const sheet = useChatterPersona(creatorId);
  const limits = useCreatorLimits(creatorId);
  const read = useTeamQuestions(creatorId, conversationId);
  const tickets = useTickets(creatorId, conversationId);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  // A view that opens takes the focus on its title. The first one is ready to type in, except under a finger, where
  // the keyboard would cover what is already known; without `takesFocus`, the host decides.
  useEffect(() => {
    if (moved.current) heading.current?.focus({ preventScroll: true });
    else if (takesFocus) {
      const field = window.matchMedia('(pointer: coarse)').matches
        ? null
        : root.current?.querySelector('input');
      (field ?? heading.current)?.focus({ preventScroll: true });
    }
    moved.current = true;
  }, [view.at, takesFocus]);

  const shell = (title: string, back: boolean, children: ReactNode): JSX.Element => (
    <div ref={root} className="ah" role="region" aria-label={`Demander à ${creatorName}`}>
      <header className="ah__head">
        {back ? (
          <button
            type="button"
            className="nv-iconbtn ah-quiet"
            aria-label="Revenir"
            onClick={() => {
              setView(HOME);
            }}
          >
            <Icon name="back" />
          </button>
        ) : null}
        <h2 ref={heading} tabIndex={-1} className="nv-h2">
          {title}
        </h2>
        <button type="button" className="nv-iconbtn ah-quiet" aria-label="Fermer" onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      {children}
    </div>
  );

  if (read.data === undefined)
    return shell(
      `Demander à ${creatorName}`,
      false,
      <div className="ah__body">
        {read.isError ? (
          <Failure onRetry={() => void read.refetch()} />
        ) : (
          <Skeleton label="Chargement de ce qu’on sait d’elle…">
            <SkeletonCard lines={4} />
          </Skeleton>
        )}
      </div>,
    );

  const { questions, open, nextReadAt, waitingPhrases } = read.data;
  const groups = herSheetGroups(sheet.data?.sheet ?? null, limits.data?.stops);

  if (view.at === 'ask')
    return shell(
      'Ta question',
      true,
      <AskForm
        creatorId={creatorId}
        creatorName={creatorName}
        conversationId={conversationId}
        text={view.text}
        sheetSays={view.sheetSays}
        nextReadAt={nextReadAt}
        onSent={(id) => {
          setQuery('');
          setView({ at: 'question', id });
        }}
      />,
    );

  if (view.at === 'ticket' && conversationId !== null && tickets.data !== undefined)
    return shell(
      'Pour lui seul',
      true,
      <TicketForm
        creatorId={creatorId}
        creatorName={creatorName}
        conversationId={conversationId}
        lines={fanLines}
        limits={herLimitLines(groups)}
        tickets={tickets.data}
        onSent={({ id }) => {
          setView({ at: 'order', id });
        }}
      />,
    );

  const order = view.at === 'order' ? tickets.data?.tickets.find((one) => one.id === view.id) : undefined;
  if (order !== undefined && tickets.data !== undefined)
    return shell(
      ticketHeading(order, creatorName),
      true,
      <TicketView
        creatorId={creatorId}
        creatorName={creatorName}
        one={order}
        zone={tickets.data.timeZone}
        onWithdrawn={() => {
          setView(HOME);
        }}
      />,
    );

  const chosen = view.at === 'question' ? questions.find((one) => one.id === view.id) : undefined;
  if (chosen !== undefined)
    return shell(
      chosen.state === 'waiting'
        ? 'C’est demandé'
        : chosen.state === 'refused'
          ? 'Elle n’en parle pas'
          : `${creatorName} a répondu`,
      true,
      <QuestionView
        creatorId={creatorId}
        creatorName={creatorName}
        question={chosen}
        phrases={waitingPhrases}
        alone={conversationId === null}
        onWithdrawn={() => {
          setView(HOME);
        }}
        onRead={onClose}
      />,
    );

  return shell(
    `Demander à ${creatorName}`,
    false,
    <Home
      creatorId={creatorId}
      creatorName={creatorName}
      query={query}
      onQuery={setQuery}
      onClose={onClose}
      groups={groups}
      sheetDown={sheet.isError}
      questions={questions}
      here={conversationId === null ? [] : read.data.stories.map((story) => story.questionId)}
      open={open}
      alone={conversationId === null}
      phrases={waitingPhrases}
      lastFanLine={lastFanLine}
      forHim={
        conversationId === null || tickets.data === undefined || tickets.data.tickets.length === 0 ? null : (
          <TicketRows
            part="asked"
            creatorName={creatorName}
            conversationId={conversationId}
            tickets={tickets.data}
            onOpen={(id) => {
              setView({ at: 'order', id });
            }}
          />
        )
      }
      another={
        conversationId === null || tickets.data === undefined ? null : (
          <TicketRows
            part="new"
            creatorName={creatorName}
            conversationId={conversationId}
            tickets={tickets.data}
            onOpen={() => {
              setView({ at: 'ticket' });
            }}
          />
        )
      }
      onAsk={(text, sheetSays) => {
        setView({ at: 'ask', text, sheetSays });
      }}
      onOpen={(id) => {
        setView({ at: 'question', id });
      }}
    />,
  );
}

function Home({
  creatorId,
  creatorName,
  query,
  onQuery,
  onClose,
  groups,
  sheetDown,
  questions,
  here,
  open,
  alone,
  phrases,
  lastFanLine,
  forHim,
  another,
  onAsk,
  onOpen,
}: {
  creatorId: CreatorId;
  creatorName: string;
  query: string;
  onQuery: (query: string) => void;
  onClose: () => void;
  groups: readonly HerFactGroup[];
  sheetDown: boolean;
  questions: readonly TeamQuestion[];
  /** The questions asked for this fan. */
  here: readonly string[];
  open: boolean;
  /** Without a conversation beside it. */
  alone: boolean;
  phrases: readonly string[];
  lastFanLine: string | null;
  /** What was asked for him alone, then the way to ask for more. */
  forHim: ReactNode;
  another: ReactNode;
  onAsk: (text: string, sheetSays: string | null) => void;
  onOpen: (id: string) => void;
}): JSX.Element {
  const field = useRef<HTMLInputElement>(null);
  const now = useNow();
  // In a window of its own, the search is what he came for; the window has taken the focus by then.
  useEffect(() => {
    if (!alone) return;
    const frame = requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [alone]);
  const asked = questions.filter((one) => here.includes(one.id));
  const said = herSaidFacts(questions);
  return (
    <div className="ah__body">
      <label className="ah-search nv-field__control">
        <Icon name="search" />
        <input
          ref={field}
          value={query}
          placeholder="Son chat, sa ville, ses goûts"
          aria-label={`Chercher dans ce qu’on sait ${ofName(creatorName)}`}
          autoComplete="off"
          maxLength={QUESTION_MAX}
          onChange={(event) => {
            onQuery(event.target.value);
          }}
          // The page leaves Escape to whoever is writing: here it empties the search, then closes.
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (query === '') onClose();
            else onQuery('');
          }}
        />
        {query === '' ? null : (
          <button
            type="button"
            className="nv-iconbtn ah-quiet ah-search__clear"
            aria-label="Effacer"
            onClick={() => {
              onQuery('');
              field.current?.focus();
            }}
          >
            <Icon name="close" />
          </button>
        )}
      </label>
      {query.trim() !== '' ? (
        <Results
          creatorId={creatorId}
          creatorName={creatorName}
          query={query}
          groups={groups}
          questions={questions}
          open={open}
          alone={alone}
          phrases={phrases}
          now={now}
          onAsk={onAsk}
        />
      ) : (
        <>
          {lastFanLine?.includes('?') !== true ? null : (
            <section>
              <h3 className="nv-h3">Il vient de demander</h3>
              <button
                type="button"
                className="ah-now"
                onClick={() => {
                  onQuery(lastFanLine.slice(0, QUESTION_MAX));
                }}
              >
                <span>{quoted(lastFanLine)}</span>
                <Icon name="next" />
              </button>
            </section>
          )}
          {asked.length === 0 && forHim === null ? null : (
            <section>
              <h3 className="nv-h3">Pour ce fan</h3>
              {forHim}
              {asked.map((one) => (
                <button
                  key={one.id}
                  type="button"
                  className="ah-row"
                  onClick={() => {
                    onOpen(one.id);
                  }}
                >
                  <Icon
                    name={one.state === 'waiting' ? 'waiting' : one.state === 'refused' ? 'blocked' : 'done'}
                  />
                  <span>
                    {one.question}
                    <small data-tone={one.state === 'answered' ? 'said' : undefined}>
                      {one.state === 'waiting'
                        ? whenRead(creatorName, one.readAt, now)
                        : one.state === 'refused'
                          ? 'Elle préfère ne pas répondre'
                          : `${creatorName} a répondu`}
                    </small>
                  </span>
                  <Icon name="next" />
                </button>
              ))}
            </section>
          )}
          {another}
          {said.length + groups.length === 0 && !sheetDown ? (
            <p className="ah-muted">
              Rien n’est encore écrit sur elle. Cherche quand même, puis demande-lui.
            </p>
          ) : (
            <section>
              <h3 className="nv-h3">Ce qu’on sait {ofName(creatorName)}</h3>
              {sheetDown ? <p className="ah-muted">Sa fiche ne s’ouvre pas pour l’instant.</p> : null}
              {groups.map((group, index) => (
                <Group key={group.key} group={group} open={index === 0 && group.key === 'limits'} />
              ))}
              {said.length === 0 ? null : (
                <Group group={{ key: 'said', title: 'Ce qu’elle a répondu', facts: said }} open={false} />
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Group({ group, open }: { group: HerFactGroup; open: boolean }): JSX.Element {
  return (
    <details className="nv-disclosure nv-disclosure--flush ah-group" data-key={group.key} open={open}>
      <summary>
        <span className="nv-disclosure__title">
          {group.key === 'limits' ? <Icon name="blocked" /> : null}
          {group.title}
        </span>
      </summary>
      <dl className="nv-disclosure__body ah-facts">
        {group.facts.map((fact) => (
          <div key={fact.key}>
            <dt>{fact.label}</dt>
            <dd>
              <EachLine fact={fact} />
              {fact.said?.audience === 'team' ? <KeepIt /> : null}
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function Results({
  creatorId,
  creatorName,
  query,
  groups,
  questions,
  open,
  alone,
  phrases,
  now,
  onAsk,
}: {
  creatorId: CreatorId;
  creatorName: string;
  query: string;
  groups: readonly HerFactGroup[];
  questions: readonly TeamQuestion[];
  open: boolean;
  alone: boolean;
  phrases: readonly string[];
  now: Date;
  onAsk: (text: string, sheetSays: string | null) => void;
}): JSX.Element {
  const found = findHer(query, groups, questions);
  if (found.kind === 'closed')
    return (
      <section role="status">
        <p className="ah-value">{found.subject}</p>
        <p className="ah-keep">
          <Icon name="blocked" />
          Elle n’en parle pas
        </p>
        <p className="ah-muted">Change de sujet, on ne lui pose pas la question.</p>
      </section>
    );
  const { text, sheetSays, facts } =
    found.kind === 'waiting'
      ? { text: found.question.question, sheetSays: null, facts: [] }
      : {
          text: asQuestion(query),
          sheetSays: found.facts.find(({ fact }) => fact.said === undefined)?.fact ?? null,
          facts: found.facts,
        };
  const ask = open ? (
    <button
      type="button"
      className={`nv-btn ${facts.length > 0 ? 'nv-btn--soft' : 'nv-btn--neon'} ah-wide`}
      onClick={() => {
        onAsk(text, sheetSays === null ? null : sheetLineOf(sheetSays));
      }}
    >
      {found.kind === 'waiting'
        ? alone
          ? 'Me prévenir aussi'
          : 'Le demander aussi pour ce fan'
        : `Poser la question à ${creatorName}`}
    </button>
  ) : (
    <p className="ah-muted">
      L’agence n’a pas encore ouvert les questions : on ne peut pas lui en poser pour l’instant.
    </p>
  );
  if (found.kind === 'waiting') {
    const { question } = found;
    return (
      <>
        <section role="status">
          <h3 className="nv-h3">
            {question.mine ? 'Tu l’as déjà demandé' : `${question.askedBy ?? 'L’agence'} l’a déjà demandé`}
          </h3>
          <p>{quoted(question.question)}</p>
          <p className="ah-muted">{whenRead(creatorName, question.readAt, now)}.</p>
        </section>
        {question.mine ? null : ask}
        <Meanwhile phrases={phrases} />
      </>
    );
  }
  return (
    <>
      <section role="status">
        {facts.length === 0 ? (
          <>
            <h3 className="nv-h3">On ne le sait pas encore</h3>
            <p className="ah-muted">Rien là-dessus dans sa fiche ni dans ses réponses.</p>
          </>
        ) : (
          facts.map(({ fact, group }) => (
            <FactLine
              key={fact.key}
              creatorId={creatorId}
              creatorName={creatorName}
              fact={fact}
              group={group}
              query={query}
              now={now}
            />
          ))
        )}
      </section>
      <section>
        {facts.length === 0 ? null : <h3 className="nv-h3">Ce n’est pas ça ?</h3>}
        {ask}
      </section>
    </>
  );
}

function Meanwhile({ phrases }: { phrases: readonly string[] }): JSX.Element | null {
  if (phrases.length === 0) return null;
  return (
    <section>
      <h3 className="nv-h3">En attendant, dis-lui</h3>
      {phrases.map((phrase) => (
        <CopyWords key={phrase} text={phrase} />
      ))}
    </section>
  );
}

function AskForm({
  creatorId,
  creatorName,
  conversationId,
  text: first,
  sheetSays,
  nextReadAt,
  onSent,
}: {
  creatorId: CreatorId;
  creatorName: string;
  conversationId: ConversationId | null;
  text: string;
  sheetSays: string | null;
  nextReadAt: string | null;
  onSent: (id: string) => void;
}): JSX.Element {
  const client = useQueryClient();
  const now = useNow();
  // One id for the form: a second tap after a lost answer writes nothing twice.
  const [id] = useState(() => crypto.randomUUID());
  const [text, setText] = useState(first);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const area = useGrowingArea(text);
  const send = async (): Promise<void> => {
    setBusy(true);
    setFailed(null);
    const outcome = await askHer(creatorId, {
      id,
      question: text.trim(),
      conversationId,
      ...(sheetSays === null ? {} : { sheetSays }),
    });
    if (outcome.kind !== 'ok') {
      setFailed(failureWords(outcome));
      setBusy(false);
      return;
    }
    await readTeamAgain(client);
    onSent(outcome.value.id);
  };
  return (
    <form
      className="ah__form"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim() !== '' && !busy) void send();
      }}
    >
      <div className="ah__body">
        <div className="nv-field">
          <label className="ah-label" htmlFor={id}>
            Ce que {creatorName} va lire
          </label>
          <textarea
            ref={area}
            id={id}
            className="nv-field__control grow-area ah-area"
            rows={3}
            maxLength={QUESTION_MAX}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
        </div>
        {sheetSays === null ? null : (
          <p className="ah-muted">Elle verra aussi ce que dit sa fiche. {sheetSays}</p>
        )}
      </div>
      <footer className="ah__foot">
        {failed === null ? (
          <p className="ah-muted">
            {nextReadAt === null ? (
              <>Elle la trouvera en ouvrant Impera.</>
            ) : (
              <>
                Elle la reçoit <b>{momentWords(nextReadAt, now, readerZone())}</b>.
              </>
            )}{' '}
            {conversationId === null ? 'Elle ne voit pas qui demande.' : 'Le pseudo du fan n’y est pas.'}
          </p>
        ) : (
          <p className="ah-failed" role="alert">
            {failed}
          </p>
        )}
        <button type="submit" className="nv-btn nv-btn--neon ah-wide" disabled={busy || text.trim() === ''}>
          Envoyer à {creatorName}
        </button>
      </footer>
    </form>
  );
}

function QuestionView({
  creatorId,
  creatorName,
  question,
  phrases,
  alone,
  onWithdrawn,
  onRead,
}: {
  creatorId: CreatorId;
  creatorName: string;
  question: TeamQuestion;
  phrases: readonly string[];
  alone: boolean;
  onWithdrawn: () => void;
  onRead: () => void;
}): JSX.Element {
  const client = useQueryClient();
  const now = useNow();
  const [failed, setFailed] = useState<string | null>(null);
  const words = useRef<HTMLParagraphElement>(null);
  // Asked for no fan: read here, it leaves « Tes demandes ». In a conversation, the answer's own block says so.
  const read = alone ? (
    <footer className="ah__foot">
      {failed === null ? null : (
        <p className="ah-failed" role="alert">
          {failed}
        </p>
      )}
      <button
        type="button"
        className="nv-btn nv-btn--soft ah-wide"
        onClick={() => {
          void tellSaid(creatorId, question.id, null).then(async (outcome) => {
            // Asked for a fan, or by somebody else: he has no line of his own to close.
            const nothing = outcome.kind === 'refused' && outcome.code === 'creator_question_not_found';
            if (outcome.kind !== 'ok' && !nothing) {
              setFailed(failureWords(outcome));
              return;
            }
            await readTeamAgain(client);
            onRead();
          });
        }}
      >
        J’ai lu
      </button>
    </footer>
  ) : null;
  if (question.state === 'answered')
    return (
      <>
        <div className="ah__body">
          <section>
            <p className="ah-muted">{question.question}</p>
            <p className="ah-big" ref={words}>
              {question.answer}
            </p>
            {question.audience === 'team' ? (
              <KeepIt />
            ) : (
              <div className="ah-answer__acts">
                <CopyHerAnswer creatorId={creatorId} question={question} shown={words} />
              </div>
            )}
          </section>
          <p className="ah-muted">
            {question.lasts === 'week'
              ? 'Vrai cette semaine. Ensuite, on pourra lui redemander.'
              : 'Gardé avec sa fiche. Personne ne le lui redemandera.'}
          </p>
        </div>
        {read}
      </>
    );
  if (question.state === 'refused')
    return (
      <>
        <div className="ah__body">
          <section>
            <p className="ah-big">{question.question}</p>
            <p className="ah-muted">
              Elle préfère ne pas répondre. On ne le lui redemande pas, change de sujet avec lui.
            </p>
          </section>
        </div>
        {read}
      </>
    );
  return (
    <>
      <div className="ah__body">
        <section>
          <p className="ah-big">{question.question}</p>
          <p className="ah-muted">
            {whenRead(creatorName, question.readAt, now)}.{' '}
            {alone
              ? 'Sa réponse s’affichera dans ton Aujourd’hui.'
              : 'Sa réponse s’affiche ici, dans la conversation.'}
          </p>
          {question.mine ? null : (
            <p className="ah-muted">
              Demandé par {question.askedBy ?? 'l’agence'}, {agoWords(question.askedAt, now, readerZone())}
            </p>
          )}
        </section>
        <Meanwhile phrases={phrases} />
        {alone ? null : (
          <section>
            <h3 className="nv-h3">Si tu as fini ton shift</h3>
            <p className="ah-muted">Celui qui reprend le fan reçoit sa réponse avec toute l’histoire.</p>
          </section>
        )}
      </div>
      {question.mine ? (
        <footer className="ah__foot">
          {failed === null ? null : (
            <p className="ah-failed" role="alert">
              {failed}
            </p>
          )}
          <button
            type="button"
            className="nv-btn nv-btn--soft ah-wide"
            onClick={() => {
              void withdrawQuestion(creatorId, question.id).then(async (outcome) => {
                if (outcome.kind !== 'ok') setFailed(failureWords(outcome));
                await readTeamAgain(client);
                if (outcome.kind === 'ok') onWithdrawn();
              });
            }}
          >
            Retirer ma question
          </button>
        </footer>
      ) : null}
    </>
  );
}
