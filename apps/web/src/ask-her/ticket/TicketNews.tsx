import type { ConversationId, CreatorId } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { useTickets } from './api';
import { stageOf, stageWords, ticketTitle } from './model';
import '../ask-her.css';

import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Icon } from '@/shell/Icon';

/** What he has read of them, on this computer: an id and where it stood, nothing of the fan. */
const SEEN = 'impera.tickets-seen';
const KEPT = 60;
function seenNow(): readonly string[] {
  try {
    return (localStorage.getItem(SEEN) ?? '').split(' ').filter((one) => one !== '');
  } catch {
    return [];
  }
}

/**
 * What she said of a photo, a video or a cam, at the foot of the conversation it was asked in: a detail she misses
 * or an hour to find stays until it is given, her yes or her no until it is opened.
 */
export function TicketNews({
  creatorId,
  creatorName,
  conversationId,
  onOpen,
}: {
  creatorId: CreatorId;
  creatorName: string;
  conversationId: ConversationId;
  onOpen: (id: string) => void;
}): JSX.Element | null {
  const read = useTickets(creatorId, conversationId).data;
  const now = useNow();
  const [seen, setSeen] = useState(seenNow);
  const one = read?.tickets.find((ticket) => {
    const stage = stageOf(ticket);
    return (
      stage === 'info' ||
      stage === 'hour' ||
      ((stage === 'yes' || stage === 'no') && !seen.includes(`${ticket.id}:${stage}`))
    );
  });
  if (read === undefined || one === undefined) return null;
  const stage = stageOf(one);
  const words = stageWords(one, creatorName, read.timeZone, now, readerZone());
  return (
    <section className="ah-answer" data-strip="" aria-label={words}>
      <div className="ah-line at-news">
        <div>
          {stage === 'info' || stage === 'hour' ? (
            <p className="ah-keep">
              <Icon name={stage === 'info' ? 'message' : 'waiting'} />
              {words}
            </p>
          ) : (
            <p className="ah-answer__who">{words}</p>
          )}
          <p className="ah-muted">
            {stage === 'hour' ? 'Il a déjà payé sa cam' : ticketTitle(one.ticket, read.timeZone, now)}
          </p>
        </div>
        <button
          type="button"
          className="nv-btn nv-btn--soft nv-btn--sm"
          onClick={() => {
            const next = [...seen, `${one.id}:${stage}`].slice(-KEPT);
            setSeen(next);
            try {
              localStorage.setItem(SEEN, next.join(' '));
            } catch {
              // Full or refused: it comes back next time, nothing is lost.
            }
            onOpen(one.id);
          }}
        >
          {stage === 'info' ? 'Lui répondre' : stage === 'hour' ? 'Choisir l’heure' : 'Voir'}
        </button>
      </div>
    </section>
  );
}
