import type { CreatorId, MyTicket } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { KindIcon } from './TicketRows';
import { stageOf, stageWords, ticketTitle } from './model';

import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { Icon } from '@/shell/Icon';

/** A photo, a video or a cam he asked for, on his « Aujourd'hui »: what she said of it, then the fan it is for. */
export function MyTicketRow({
  creatorId,
  creatorName,
  one,
  zone,
  reads,
}: {
  creatorId: CreatorId;
  creatorName: string;
  one: MyTicket;
  zone: string;
  /** Off his shift, he reads where it stands and opens nothing. */
  reads: boolean;
}): JSX.Element {
  const now = useNow();
  const stage = stageOf(one);
  const words = stageWords(one, creatorName, zone, now, readerZone());
  const conversation = reads ? one.fan.conversationId : null;
  const body = (
    <>
      <KindIcon kind={one.ticket.content.kind} />
      <span>
        <b>{ticketTitle(one.ticket, zone, now)}</b>
        {stage === 'waits' ? null : <em>{words}</em>}
        <small>{stage === 'waits' ? `${one.fan.name}, ${words}` : one.fan.name}</small>
      </span>
      {conversation !== null ? <Icon name="next" /> : null}
    </>
  );
  return (
    <li>
      {conversation !== null ? (
        <Link to="/suivi" search={{ conversation, creatrice: creatorId }} className="ah-row ah-asked">
          {body}
        </Link>
      ) : (
        <div className="ah-row ah-asked">{body}</div>
      )}
    </li>
  );
}
