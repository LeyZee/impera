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

/** Before when he pays; null when nothing is awaited of him, or while no delay is typed and no hour is agreed. */
export function payByOf(order: ToPay, payMinutes: number | null): Date | null {
  if (order.state !== 'creator_yes' || order.depositMinor === null || order.decidedAt === null) return null;
  const ends = [
    ...(payMinutes === null ? [] : [order.decidedAt.getTime() + payMinutes * MINUTE_MS]),
    ...(order.hour === null ? [] : [order.hour.getTime()]),
  ];
  return ends.length === 0 ? null : new Date(Math.min(...ends));
}

/** A closed order he pays after all is still his for this long: later, a tip of his is about something else. */
export const LATE_PAYMENT_MS = 7 * 24 * 3_600_000;
