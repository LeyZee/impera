import type { CreatorCustomOrder } from '@impera/contracts';

import { awaitsDrop, isLate, isPressing, leftWords } from '@/screens/orders/model';

/*
 * A fan's order as her phone says it, the same on its card and under « + »: in one short line, and in one order. Pure.
 */

/** What cannot wait: late, or a cam of tonight he wants to pay now. */
export const comesFirst = (order: CreatorCustomOrder, now: Date): boolean =>
  isLate(order, now) || isPressing(order);

/** What cannot wait, then who waits for a yes, then what is to make again, then what is paid and has time left. */
export const rankOf = (order: CreatorCustomOrder, now: Date): number =>
  comesFirst(order, now) ? 0 : order.step === 'decide' ? 1 : order.redo !== null ? 2 : 3;

/** What she has to make and drop, the most pressing first. */
export const toMake = (orders: readonly CreatorCustomOrder[], now: Date): CreatorCustomOrder[] =>
  orders.filter(awaitsDrop).sort((a, b) => rankOf(a, now) - rankOf(b, now));

/** « En retard », « À refaire », « Payé, encore 2 jours ». */
export const paidWords = (order: CreatorCustomOrder, now: Date): string =>
  isLate(order, now)
    ? 'En retard'
    : order.redo !== null
      ? 'À refaire'
      : order.deliverBy === null
        ? 'Payé, à faire'
        : `Payé, ${leftWords(order.deliverBy, now) ?? 'à faire'}`;
