import type { CustomOrderKind } from '@impera/contracts';
import type { JSX } from 'react';

import { OrderIcon, type OrderLook } from './OrderIcon';

import { UrgentTag } from '@/shell/WaitLine';

/** Where an order stands: what is the reader's to do in ink, the rest in grey. */
export interface OrderStand {
  readonly lead: string;
  readonly rest: string | null;
  readonly look: OrderLook;
  /** Past its time, or to make again: its first words in amber. */
  readonly warn?: boolean;
}

export function StandWords({ stand }: { stand: OrderStand }): JSX.Element {
  return (
    <>
      {stand.look === 'full' ? (
        <strong data-warn={stand.warn === true || undefined}>{stand.lead}</strong>
      ) : (
        stand.lead
      )}
      {stand.rest === null ? null : `, ${stand.rest}`}
    </>
  );
}

/** One order in a list: what it is and for whom, where it stands, and its amount. The row around it is `fo-row`. */
export function OrderLine({
  kind,
  name,
  fan,
  stand,
  amount = null,
  maybe = false,
  urgent = false,
}: {
  kind: CustomOrderKind;
  name: string;
  fan: string;
  stand: OrderStand;
  amount?: string | null;
  /** Not paid yet: the amount in grey. */
  maybe?: boolean;
  urgent?: boolean;
}): JSX.Element {
  return (
    <>
      <OrderIcon kind={kind} look={stand.look} />
      <span className="fo-row__name" data-off={stand.look === 'off' || undefined}>
        <b>{name}</b> <span>{fan}</span>
      </span>
      {amount === null ? null : (
        <span className="fo-row__amount" data-maybe={maybe || undefined}>
          {amount}
        </span>
      )}
      <span className="fo-row__stand">
        {urgent ? (
          <>
            <UrgentTag />{' '}
          </>
        ) : null}
        <StandWords stand={stand} />
      </span>
    </>
  );
}
