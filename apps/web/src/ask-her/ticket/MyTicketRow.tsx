import type { CreatorId, MyTicket } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { standOf, ticketName } from './model';

import { euros } from '@/creators/custom-prices/model';
import { OrderLine } from '@/fan-orders/OrderLine';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';

/** A photo, a video or a cam he asked for, on his « Aujourd'hui »: what it is, for whom, and whose turn it is. */
export function MyTicketRow({
  creatorId,
  creatorName,
  one,
  zone,
}: {
  creatorId: CreatorId;
  creatorName: string;
  one: MyTicket;
  zone: string;
}): JSX.Element {
  const now = useNow();
  const { content } = one.ticket;
  const conversation = one.fan.conversationId;
  const body = (
    <OrderLine
      kind={content.kind}
      name={ticketName(content)}
      fan={one.fan.name}
      stand={standOf(one, creatorName, zone, now, readerZone())}
      amount={one.priceMinor === null || one.state === 'expired' ? null : euros(one.priceMinor)}
    />
  );
  return (
    <li>
      {conversation !== null ? (
        <Link to="/suivi" search={{ conversation, creatrice: creatorId }} className="fo-row">
          {body}
        </Link>
      ) : (
        <div className="fo-row">{body}</div>
      )}
    </li>
  );
}
