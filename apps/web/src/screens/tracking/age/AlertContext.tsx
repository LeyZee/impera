import type { MessageView } from '@impera/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, type JSX } from 'react';

import { AroundRefused, fetchAround } from '../age-case/api';

import { clockAt, dayOf, longDay, readerZone } from '@/scheduling/time';

/** The message that alerted: the inbound one written at that instant, else the last inbound before it. */
export function alertingOf(items: readonly MessageView[], at: string): string | null {
  const time = Date.parse(at);
  let found: MessageView | null = null;
  for (const message of items) {
    if (message.direction !== 'inbound') continue;
    if (Date.parse(message.platformCreatedAt) <= time) found = message;
  }
  return found?.id ?? null;
}

/** The message that alerted, on the page: « Voir le message » comes back to it. */
const ALERTING_ID = 'ag-alerting-message';

export const showAlertingMessage = (): void => {
  document.getElementById(ALERTING_ID)?.scrollIntoView({ block: 'center' });
};

/**
 * The conversation opened on the message that raised a doubt on his age (Charles, 03/12: « directement au message qui a
 * posé problème, avec le contexte »; scene 6): the messages around it, the one that alerted circled with its hour. For
 * the owner and the managers of her; anyone else is refused by the server and sees nothing here. His words stay in
 * this screen.
 */
export function AlertContext({
  creatorId,
  conversationId,
  at,
  strong,
}: {
  creatorId: string;
  conversationId: string;
  at: string;
  /** Red for a strong suspicion only; a doubt is circled in amber (scene 12). */
  strong: boolean;
}): JSX.Element | null {
  const query = useQuery({
    queryKey: ['messages-around', creatorId, conversationId, at],
    queryFn: () => fetchAround(creatorId, conversationId, at),
    retry: (count, error) => !(error instanceof AroundRefused) && count < 2,
  });
  const items = query.data ?? [];
  const hit = alertingOf(items, at);
  useEffect(() => {
    if (hit !== null) showAlertingMessage();
  }, [hit]);
  if (query.data === undefined || items.length === 0) return null;
  const zone = readerZone();
  return (
    <section
      className={`ag-context${strong ? '' : ' ag-context--doubt'}`}
      aria-label="Le message qui a alerté, avec son contexte"
    >
      <p className="ag-cap">
        <i />
        Ouverte sur le message qui a alerté · ses mots ne sortent pas d’ici
        <i />
      </p>
      <ol className="ag-thread">
        {items.map((message) => {
          const isHit = message.id === hit;
          return (
            <li
              key={message.id}
              id={isHit ? ALERTING_ID : undefined}
              className={`ag-msg ag-msg--${message.direction === 'inbound' ? 'in' : 'out'}${isHit ? ' is-hit' : ''}`}
            >
              {isHit ? (
                <span className="ag-hit">{`Le message qui a alerté · ${longDay(dayOf(message.platformCreatedAt, zone))}, ${clockAt(message.platformCreatedAt, zone)}`}</span>
              ) : null}
              <span
                className={`nv-bubble nv-bubble--${message.direction === 'inbound' ? 'fan' : 'creator'} ag-bubble`}
              >
                {message.text === '' ? '(média)' : message.text}
              </span>
            </li>
          );
        })}
      </ol>
      {/* The whole conversation follows: without this line the excerpt reads as its first messages, said twice. */}
      <p className="ag-cap">
        <i />
        Toute la conversation
        <i />
      </p>
    </section>
  );
}
