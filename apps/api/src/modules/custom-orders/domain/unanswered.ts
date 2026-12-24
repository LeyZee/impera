/**
 * The agency's net on a fan's order (audit des workflows du 06/12, point 1), pure: an order waiting for her answer
 * (`awaiting_creator`) whose « Temps pour répondre » has passed since its last move is told to the agency once. Her
 * delay is Charles's, typed in « Les commandes de … » (règle 8 bis): while it is empty, nothing is ever late.
 */
export interface WaitingOrder {
  readonly id: string;
  readonly creatorId: string;
  /** Its last move: the card became ready for her, or was completed since. */
  readonly updatedAt: Date;
  /** A cam of tonight he wants to pay now (ADR 0208): the agency hears of it at once, not after a delay. */
  readonly urgent?: boolean;
}

const HOUR_MS = 3_600_000;

export function unansweredOrders(
  orders: readonly WaitingOrder[],
  answerHoursOf: ReadonlyMap<string, number | null>,
  now: Date,
): readonly WaitingOrder[] {
  return orders.filter((order) => {
    if (order.urgent === true) return true;
    const hours = answerHoursOf.get(order.creatorId) ?? null;
    return hours !== null && order.updatedAt.getTime() + hours * HOUR_MS <= now.getTime();
  });
}
