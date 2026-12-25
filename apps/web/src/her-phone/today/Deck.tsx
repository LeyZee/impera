import type { CreatorCustomOrder, CreatorDecision, CreatorTask, DayLine } from '@impera/contracts';
import { Link, type LinkProps } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type JSX, type ReactNode } from 'react';

import { PHONE_NAMES } from '../names';
import { paidWords } from '../orders';
import { openDrop } from '../store';

import { answersOnCard, litOf, type Card } from './cards';

import { ticketTitle } from '@/ask-her/ticket/model';
import { pieceOf } from '@/creators/custom-orders/model';
import { readerZone } from '@/scheduling/time';
import { TASK_ICONS } from '@/screens/agenda/category';
import { DROP_FOR, firstSentence } from '@/screens/agenda/day-model';
import { CategoryIcon } from '@/screens/content/CategoryIcon';
import { dueOf } from '@/screens/content/model';
import { awaitsDrop, beforeWords, isCam, isPressing, whatOf } from '@/screens/orders/model';
import type { TodoGo, TodoLine } from '@/screens/today/day/todo';
import { Icon } from '@/shell/Icon';
import { UrgentTag } from '@/shell/WaitLine';
import type { IconName } from '@/shell/icons';

interface DeckProps {
  readonly cards: readonly Card[];
  readonly today: string;
  readonly now: Date;
  readonly onTick: (task: CreatorTask) => void;
  readonly onEssential: (line: DayLine) => void;
  readonly onDecide: (decision: CreatorDecision, key: string) => void;
  readonly onOpenDecisions: () => void;
}

/** The step from one card to the next: its width and the gap, read on the first two. */
function stepOf(list: HTMLElement): number {
  const [first, second] = list.children;
  if (!(first instanceof HTMLElement) || !(second instanceof HTMLElement)) return 0;
  return second.offsetLeft - first.offsetLeft;
}

/**
 * « Pour toi », one card at a time (maquette validée par Charles le 24/12): she pushes them sideways, the next one shows
 * its edge. One card's button is lit, the first that asks for a gesture.
 */
export function Deck(props: DeckProps): JSX.Element {
  const { cards } = props;
  const list = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);
  const lit = litOf(cards);
  const pushed = useRef(false);
  const first = cards[0]?.key;
  // Her cards arrive from several readings: the browser keeps the card it had snapped on when an earlier one slips in
  // before it. Until she pushes the deck herself, it opens on the first.
  useLayoutEffect(() => {
    if (!pushed.current && list.current !== null) list.current.scrollLeft = 0;
  }, [first, cards.length]);
  const push = (): void => {
    pushed.current = true;
  };
  const shown = Math.min(at, cards.length - 1);
  return (
    <section className="hp-deck" aria-label="Pour toi">
      <header className="hp-deck__head">
        <h2 className="nv-h3">Pour toi</h2>
        {cards.length > 1 ? (
          <span className="nv-num" aria-hidden="true">
            {shown + 1} sur {cards.length}
          </span>
        ) : null}
      </header>
      <ul
        ref={list}
        className="hp-deck__list"
        data-alone={cards.length === 1 || undefined}
        onPointerDown={push}
        onWheel={push}
        onFocus={push}
        onScroll={() => {
          const element = list.current;
          if (element === null) return;
          const step = stepOf(element);
          const end = element.scrollLeft + element.clientWidth >= element.scrollWidth - 4;
          setAt(end ? cards.length - 1 : step === 0 ? 0 : Math.round(element.scrollLeft / step));
        }}
      >
        {cards.map((card) => (
          <li key={card.key} className="hp-card hp-task">
            <Shown card={card} lit={card.key === lit} {...props} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const button = (lit: boolean): string => `nv-btn nv-btn--lg ${lit ? 'nv-btn--neon' : 'nv-btn--soft'}`;

function Face({
  mark,
  icon,
  when,
  late = false,
  title,
  detail,
  children,
}: {
  mark?: ReactNode;
  icon?: IconName;
  when: ReactNode;
  late?: boolean;
  title: string;
  detail?: string | null;
  children: ReactNode;
}): JSX.Element {
  return (
    <>
      <p className="hp-task__when" data-late={late || undefined}>
        {mark ??
          (icon === undefined ? null : (
            <span className="hp-mark" aria-hidden="true">
              <Icon name={icon} size={20} />
            </span>
          ))}
        {when}
      </p>
      <h3 className="nv-h2">{title}</h3>
      {detail === undefined || detail === null ? null : <p className="hp-task__detail">{detail}</p>}
      <div className="hp-task__acts">{children}</div>
    </>
  );
}

function Shown({
  card,
  lit,
  today,
  now,
  onTick,
  onEssential,
  onDecide,
  onOpenDecisions,
}: DeckProps & { card: Card; lit: boolean }): JSX.Element {
  switch (card.kind) {
    case 'line':
      return <Line card={card} lit={lit} today={today} onTick={onTick} />;
    case 'decision': {
      const { decision } = card;
      return (
        <Face icon="help" when="À toi de choisir" title={decision.question} detail={decision.context}>
          {answersOnCard(decision) ? (
            <div className="hp-task__two">
              {decision.answers.map((answer) => (
                <button
                  key={answer.key}
                  type="button"
                  className={button(false)}
                  onClick={() => {
                    onDecide(decision, answer.key);
                  }}
                >
                  {answer.label}
                </button>
              ))}
            </div>
          ) : (
            <button type="button" className={button(lit)} onClick={onOpenDecisions}>
              Choisir
            </button>
          )}
        </Face>
      );
    }
    case 'order': {
      const { order, late } = card;
      const words = orderWords(order, now);
      return (
        <Face
          icon={isCam(order.format) ? 'video' : 'sales'}
          when={words.when}
          late={late || order.redo !== null}
          title={words.title}
          detail={
            order.redo ??
            (order.ticket === null ? capital(whatOf(order)) : ticketTitle(order.ticket, readerZone(), now))
          }
        >
          {awaitsDrop(order) ? (
            <div className="hp-task__pair">
              <button
                type="button"
                className={button(lit)}
                onClick={() => {
                  openDrop({ kind: 'order', order: order.id });
                }}
              >
                {words.gesture}
              </button>
              <Link
                to="/agenda/commandes"
                search={{ commande: order.id }}
                className="nv-btn nv-btn--lg nv-btn--soft hp-task__more"
                aria-label={`Voir la commande de ${order.fanName}`}
              >
                <Icon name="info" size={20} />
              </Link>
            </div>
          ) : (
            <Link to="/agenda/commandes" search={{ commande: order.id }} className={button(lit)}>
              {words.gesture}
            </Link>
          )}
        </Face>
      );
    }
    case 'redo': {
      const { redone } = card;
      return (
        <Face
          mark={<CategoryIcon category={redone.category} />}
          when="À refaire"
          late
          title={PHONE_NAMES[redone.category]}
          detail={redone.redo.sentence}
        >
          <button
            type="button"
            className={button(lit)}
            onClick={() => {
              openDrop({ kind: 'drop', category: redone.category, request: null });
            }}
          >
            Refaire
          </button>
        </Face>
      );
    }
    case 'essential': {
      const { line } = card;
      const category = DROP_FOR[line.item];
      return (
        <Face
          icon="done"
          when={
            line.target > 1 ? `${String(line.done)} sur ${String(line.target)} aujourd’hui` : 'Aujourd’hui'
          }
          title={line.label}
          detail={firstSentence(line.sheet)}
        >
          <button
            type="button"
            className={button(lit)}
            onClick={() => {
              if (line.source === 'drop')
                openDrop(
                  category === undefined ? { kind: 'list' } : { kind: 'drop', category, request: null },
                );
              else onEssential(line);
            }}
          >
            {line.source === 'drop' ? 'Déposer' : 'C’est fait'}
          </button>
        </Face>
      );
    }
  }
}

function Line({
  card: { line, request },
  lit,
  today,
  onTick,
}: {
  card: Extract<Card, { kind: 'line' }>;
  lit: boolean;
  today: string;
  onTick: (task: CreatorTask) => void;
}): JSX.Element {
  const { go, task } = line;
  if (request !== null) {
    const due = dueOf(request.dueOn, today);
    return (
      <Face
        mark={<CategoryIcon category={request.category} />}
        when={request.redo === null ? due.text : `À refaire, ${due.text.toLowerCase()}`}
        late={due.late || request.redo !== null}
        title={PHONE_NAMES[request.category]}
        detail={request.redo?.sentence ?? request.reason}
      >
        <div className="hp-task__pair">
          <button
            type="button"
            className={button(lit)}
            onClick={() => {
              openDrop({ kind: 'drop', category: request.category, request: request.id });
            }}
          >
            Déposer
          </button>
          <button
            type="button"
            className="nv-btn nv-btn--lg nv-btn--soft hp-task__more"
            aria-label={`Lire la demande : ${PHONE_NAMES[request.category]}`}
            onClick={() => {
              openDrop({ kind: 'brief', request: request.id });
            }}
          >
            <Icon name="info" size={20} />
          </button>
        </div>
      </Face>
    );
  }
  return (
    <Face
      icon={task === null ? iconOf(line) : TASK_ICONS[task.category]}
      when={line.late ? 'Pas encore coché' : task === null ? 'Pour toi' : 'Aujourd’hui'}
      late={line.late}
      title={line.title}
      detail={line.detail === null ? null : capital(line.detail)}
    >
      {task === null ? (
        <Link {...wayOf(go)} className={button(lit)}>
          {gestureOf(go)}
        </Link>
      ) : (
        <button
          type="button"
          className={button(lit)}
          onClick={() => {
            onTick(task);
          }}
        >
          C’est fait
        </button>
      )}
    </Face>
  );
}

/** What an order asks of her now: an answer, what he paid for, or whether the cam took place. */
function orderWords(
  order: CreatorCustomOrder,
  now: Date,
): { when: ReactNode; title: string; gesture: string } {
  if (order.step === 'decide')
    return {
      when: isPressing(order) ? (
        <UrgentTag />
      ) : order.answerBy === null ? (
        'Un fan attend ta réponse'
      ) : (
        `Réponds ${beforeWords(order.answerBy, readerZone(), now)}`
      ),
      title: `${order.fanName} te demande`,
      gesture: 'Voir et répondre',
    };
  if (order.cam !== null)
    return {
      when: 'La cam est passée',
      title: `Ta cam avec ${order.fanName} a eu lieu ?`,
      gesture: 'Répondre',
    };
  return {
    when: paidWords(order, now),
    title: `La commande de ${order.fanName}`,
    gesture: `Déposer la ${pieceOf(order).toLowerCase()}`,
  };
}

const iconOf = (line: TodoLine): IconName =>
  line.go.to === 'questions'
    ? 'message'
    : line.go.to === 'script'
      ? 'document'
      : line.go.to === 'arrival'
        ? line.go.voice
          ? 'voice'
          : 'message'
        : line.go.to === 'content'
          ? 'document'
          : 'calendar';

function wayOf(go: TodoGo): LinkProps {
  switch (go.to) {
    case 'questions':
      return { to: '/aujourdhui/questions' };
    // Never made on her phone: her fans' orders are cards of their own.
    case 'orders':
      return { to: '/agenda/commandes' };
    case 'script':
      return { to: '/contenu/script/$dropId', params: { dropId: go.drop } };
    // A script asked with its structure is begun from Mes contenus, card by card.
    case 'content':
      return { to: '/contenu' };
    case 'arrival':
      return { to: '/aujourdhui/premiers-messages' };
    case 'week':
      return { to: '/semaine' };
  }
}

function gestureOf(go: TodoGo): string {
  switch (go.to) {
    case 'questions':
      return 'Répondre';
    case 'orders':
      return 'Voir les commandes';
    case 'script':
      return 'Ouvrir le script';
    case 'content':
      return 'Commencer';
    case 'arrival':
      return go.voice ? 'Enregistrer' : 'Relire';
    case 'week':
      return go.proposals ? 'Répondre' : 'Voir ma semaine';
  }
}

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
