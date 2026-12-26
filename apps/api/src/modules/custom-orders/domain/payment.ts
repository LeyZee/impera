import type { CustomOrderState } from '@impera/contracts';

/**
 * What a fan has to pay before she starts (Charles, 25/12/2026, « Un délai que je règle »), pure: from her yes he has
 * the « Temps pour payer » Charles typed (`payMinutes`), and never past the hour of a cam already agreed with him.
 */
export interface ToPay {
  readonly state: CustomOrderState;
  readonly depositMinor: number | null;
  /** Her yes. */
  readonly decidedAt: Date | null;
  /** The hour a ticket agreed with him; null for anything else. */
  readonly hour: Date | null;
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 3_600_000;

/** Before when he pays; null when nothing is awaited of him, or while no delay is typed and no hour is agreed. */
export function payByOf(order: ToPay, payMinutes: number | null): Date | null {
  if (order.state !== 'creator_yes' || order.depositMinor === null || order.decidedAt === null) return null;
  const ends = [
    ...(payMinutes === null ? [] : [order.decidedAt.getTime() + payMinutes * MINUTE_MS]),
    ...(order.hour === null ? [] : [order.hour.getTime()]),
  ];
  return ends.length === 0 ? null : new Date(Math.min(...ends));
}

/**
 * Whether what he pays at `paidAt` still opens again an order closed at `closedAt`: within the « Paiement en retard »
 * Charles typed (`latePaymentDays`), and never while it is empty.
 */
export function stillHis(closedAt: Date, paidAt: Date, latePaymentDays: number | null): boolean {
  return latePaymentDays !== null && paidAt.getTime() < closedAt.getTime() + latePaymentDays * DAY_MS;
}
