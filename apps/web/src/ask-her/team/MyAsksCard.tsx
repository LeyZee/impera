import { CreatorIdSchema, type MyQuestion, type MyQuestions, type MyTicket } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useId, useState, type JSX, type ReactNode } from 'react';

import { useMyQuestions } from '../api';
import { MyTicketRow } from '../ticket/MyTicketRow';
import { useMyTickets } from '../ticket/api';
import { standOf } from '../ticket/model';
import { agoWords, whenRead } from '../words';

import { AskHerDrawer } from './AskHerDrawer';
import '../ask-her.css';

import type { OrderLook } from '@/fan-orders/OrderIcon';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';

type Asked = MyQuestions['creators'][number];

/** Beyond these, what still waits is folded; what arrived never is. */
const SHOWN = 3;

/**
 * « Tes demandes à Lina » (maquette validée par Charles le 24/12), under « À toi » on a chatter's « Aujourd'hui »: what
 * she answered first, then what waits. On his shift it stays even empty, so that « Demander » never moves; off it, he
 * only reads what still waits.
 */
export function MyAsksCards({
  shiftCreatorId,
  enabled,
}: {
  /** Whose shift he holds or is about to. */
  shiftCreatorId: string | null;
  enabled: boolean;
}): JSX.Element | null {
  const read = useMyQuestions(enabled);
  if (!enabled || read.data === undefined) return null;
  // Silent while it loads or fails: her answers are in the conversations too.
  return (
    <>
      {read.data.creators
        .filter((one) => one.questions.length > 0 || (one.reads && one.creatorId === shiftCreatorId))
        .map((one) => (
          <MyAsksCard key={one.creatorId} asked={one} />
        ))}
    </>
  );
}

function MyAsksCard({ asked }: { asked: Asked }): JSX.Element {
  const { creatorName, reads, questions } = asked;
  const creatorId = CreatorIdSchema.parse(asked.creatorId);
  const title = useId();
  const read = useMyTickets(creatorId).data;
  const now = useNow();
  const tickets = read?.tickets ?? [];
  const zone = read?.timeZone ?? readerZone();
  // A photo, a video or a cam: his to do first, then what goes on without him, what is over last.
  const looks = (look: OrderLook): MyTicket[] =>
    tickets.filter((one) => standOf(one, creatorName, zone, now, readerZone(), reads).look === look);
  const toDo = looks('full');
  const going = [...looks('soft'), ...looks('off')];
  const orders = (label: string, list: readonly MyTicket[], price: boolean): JSX.Element | null =>
    list.length === 0 ? null : (
      <div>
        <div className="fo-group">
          <p className="ah-mine__title">{label}</p>
          {price ? <small>Son prix</small> : null}
        </div>
        <ul className="fo-rows" aria-label={label}>
          {list.map((one) => (
            <MyTicketRow
              key={one.id}
              creatorId={creatorId}
              creatorName={creatorName}
              one={one}
              zone={zone}
              reads={reads}
            />
          ))}
        </ul>
      </div>
    );
  // The window: closed, on the search, or on one question asked for no fan.
  const [open, setOpen] = useState<{ readonly question: string | null } | null>(null);
  const arrived = questions.filter((one) => one.state !== 'waiting').length;
  const first = Math.max(SHOWN, arrived);
  const rest = questions.slice(first);
  const line = (one: MyQuestion): JSX.Element => (
    <Asking
      key={`${one.id}${one.fan?.conversationId ?? ''}`}
      asked={asked}
      question={one}
      onOpen={() => {
        setOpen({ question: one.id });
      }}
    />
  );
  return (
    <section className="nv-plate nv-plate--pad ah-card ah-mine" aria-labelledby={title}>
      <header className="ah-mine__head">
        <h2 id={title} className="nv-h3">
          Tes demandes à {creatorName}
        </h2>
        {reads ? (
          <button
            type="button"
            className="nv-btn nv-btn--soft nv-btn--sm"
            aria-label={`Demander à ${creatorName}`}
            onClick={() => {
              setOpen({ question: null });
            }}
          >
            Demander
          </button>
        ) : null}
      </header>
      {reads ? null : <p className="ah-muted">La réponse ira à qui a le fan.</p>}
      {questions.length + tickets.length === 0 ? (
        <p className="ah-muted">
          Un fan te pose une question sur elle ? Cherche d’abord ici, la réponse est peut-être déjà connue.
        </p>
      ) : (
        <>
          {orders(
            'À toi',
            toDo,
            toDo.some((one) => one.priceMinor !== null),
          )}
          {orders('Ça suit son cours', going, false)}
          {questions.length === 0 ? null : (
            <div>
              {tickets.length === 0 ? null : <p className="ah-mine__title">Tes questions</p>}
              <ul className="ah-mine__list">{questions.slice(0, first).map(line)}</ul>
            </div>
          )}
        </>
      )}
      {rest.length === 0 ? null : (
        <details className="nv-disclosure nv-disclosure--flush ah-mine__rest">
          <summary>
            <span className="nv-disclosure__title">
              {rest.length === 1 ? 'Voir la dernière' : `Voir les ${String(rest.length)} autres`}
            </span>
          </summary>
          <ul className="ah-mine__list">{rest.map(line)}</ul>
        </details>
      )}
      {open === null ? null : (
        <Dialog
          title={`Demander à ${creatorName}`}
          className="ah-dialog"
          onClose={() => {
            setOpen(null);
          }}
        >
          <AskHerDrawer
            creatorId={creatorId}
            creatorName={creatorName}
            conversationId={null}
            opened={open.question}
            onClose={() => {
              setOpen(null);
            }}
          />
        </Dialog>
      )}
    </section>
  );
}

/** One of them: what he asked, what she said in ink, then the fan and the hour in grey. */
function Asking({
  asked,
  question,
  onOpen,
}: {
  asked: Asked;
  question: MyQuestion;
  onOpen: () => void;
}): JSX.Element {
  const now = useNow();
  const { creatorId, creatorName, reads } = asked;
  const { fan, state, answer } = question;
  const when =
    state === 'waiting'
      ? whenRead(creatorName, question.readAt, now)
      : agoWords(question.answeredAt ?? question.askedAt, now, readerZone());
  const who = fan?.name ?? (reads ? 'Tous ses fans' : null);
  const body: ReactNode = (
    <>
      <Icon name="message" />
      <span>
        <b>{question.question}</b>
        {state === 'waiting' ? null : (
          <em>{state === 'refused' ? 'Elle n’en parle pas, change de sujet' : answer}</em>
        )}
        {question.audience === 'team' ? (
          <small data-tone="keep">Pour l’équipe, ne le dis pas au fan</small>
        ) : null}
        <small>{who === null ? when : `${who}, ${when}`}</small>
      </span>
      {reads ? <Icon name="next" /> : null}
    </>
  );
  return (
    <li>
      {!reads ? (
        <div className="ah-row ah-asked">{body}</div>
      ) : fan === null ? (
        <button type="button" className="ah-row ah-asked" onClick={onOpen}>
          {body}
        </button>
      ) : (
        <Link
          to="/suivi"
          search={{ conversation: fan.conversationId, creatrice: creatorId }}
          className="ah-row ah-asked"
        >
          {body}
        </Link>
      )}
    </li>
  );
}
