import type { ConversationId, TeamTickets } from '@impera/contracts';
import type { JSX } from 'react';

import { begunDraft } from './drafts';
import { stageOf, stageWords, ticketTitle, type TicketStage } from './model';
import './ticket.css';

import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Icon } from '@/shell/Icon';
import type { IconName } from '@/shell/icons';

export const STAGE_ICONS: Readonly<Record<TicketStage, IconName>> = {
  waits: 'waiting',
  info: 'message',
  yes: 'done',
  no: 'blocked',
  paid: 'done',
  closed: 'done',
};

/** What is asked for him alone, then the way to ask: one request at a time. */
export function TicketRows({
  part,
  creatorName,
  conversationId,
  tickets,
  onOpen,
}: {
  part: 'asked' | 'new';
  creatorName: string;
  conversationId: ConversationId;
  tickets: TeamTickets;
  onOpen: (id: string) => void;
}): JSX.Element | null {
  const now = useNow();
  if (part === 'asked') {
    return (
      <>
        {tickets.tickets.map((one) => {
          const stage = stageOf(one);
          return (
            <button
              key={one.id}
              type="button"
              className="ah-row"
              onClick={() => {
                onOpen(one.id);
              }}
            >
              <Icon name={STAGE_ICONS[stage]} />
              <span>
                {ticketTitle(one.ticket, tickets.timeZone, now)}
                <small data-tone={stage === 'info' ? 'keep' : stage === 'yes' ? 'said' : undefined}>
                  {stageWords(one, creatorName, tickets.timeZone, now, readerZone())}
                </small>
              </span>
              <Icon name="next" />
            </button>
          );
        })}
      </>
    );
  }
  const begun = begunDraft(conversationId);
  if (tickets.waiting)
    // Asked through Lyah, it is not among the tickets above: said here, or nobody would know why.
    return tickets.tickets.some((one) => one.state === 'awaiting_creator') ? null : (
      <section>
        <h3 className="nv-h3">Il te faut autre chose</h3>
        <p className="ah-muted">Une demande de ce fan attend déjà la réponse de {creatorName}.</p>
      </section>
    );
  return (
    <section>
      <h3 className="nv-h3">Il te faut autre chose</h3>
      <button
        type="button"
        className="ah-row"
        onClick={() => {
          onOpen('');
        }}
      >
        <Icon name="video" className="at-tint" />
        <span>
          Une photo, une vidéo ou une cam pour lui
          {begun === null ? null : (
            <small>
              {begun.missing === 0
                ? 'Prête à envoyer'
                : `Commencée, encore ${String(begun.missing)} à remplir`}
            </small>
          )}
        </span>
        <Icon name="next" />
      </button>
    </section>
  );
}
