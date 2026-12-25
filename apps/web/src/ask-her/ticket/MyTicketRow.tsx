import type { CreatorId, MyTicket } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { standOf } from './model';

import { euros } from '@/creators/custom-prices/model';
import { OrderLine } from '@/fan-orders/OrderLine';
import { orderName } from '@/fan-orders/words';
import { readerZone } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';

/** A photo, a video or a cam he asked for, on his « Aujourd'hui »: what it is, for whom, and whose turn it is. */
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
  const { content } = one.ticket;
  const conversation = reads ? one.fan.conversationId : null;
  const body = (
    <OrderLine
      kind={content.kind}
      name={orderName(
        content.kind,
        content.kind === 'photo' ? null : content.minutes,
        content.kind === 'photo' ? content.count : 1,
      )}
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
