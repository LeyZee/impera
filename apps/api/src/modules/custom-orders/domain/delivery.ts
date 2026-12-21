import { isPerMinute, type CustomFormat, type CustomOrderState } from '@impera/contracts';

/**
 * « Une vidéo à faire » (maquette « Commandes de fans » v4, § 3), pure: a made order (not a cam) is hers to do once
 * paid, or from her yes when nothing is paid first, and is due her « Délai de livraison » later (`deliveryDays`,
 * typed by Charles, règle 8 bis). While the delay is empty, nothing is ever due nor late.
 */
export interface MadeOrder {
  readonly state: CustomOrderState;
  readonly format: CustomFormat | null;
  readonly depositMinor: number | null;
  /** Her yes. */
  readonly decidedAt: Date | null;
  /** Its last move: for a paid one, its payment. */
  readonly updatedAt: Date;
}

const DAY_MS = 24 * 3_600_000;

/** When it became hers to do; null when it is not (yet) a made order to do. */
export function todoSince(order: MadeOrder): Date | null {
  if (order.format === null || isPerMinute(order.format)) return null;
  if (order.state === 'deposit_paid') return order.updatedAt;
  if (order.state === 'creator_yes' && order.depositMinor === null) return order.decidedAt;
  return null;
}

/** Before when she delivers it; null for a cam, an order not to do, or without a delay typed. */
export function deliverByOf(order: MadeOrder, deliveryDays: number | null): Date | null {
  const since = todoSince(order);
  return since === null || deliveryDays === null ? null : new Date(since.getTime() + deliveryDays * DAY_MS);
}

/** Past its delivery time at `now`. */
export const isOverdue = (order: MadeOrder, deliveryDays: number | null, now: Date): boolean => {
  const by = deliverByOf(order, deliveryDays);
  return by !== null && by.getTime() <= now.getTime();
};
