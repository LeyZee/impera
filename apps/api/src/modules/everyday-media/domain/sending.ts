import type { EverydaySending, EverydaySettings } from '@impera/contracts';

/*
 * How many photos and videos of her everyday folder a fan receives (ADR 0203 § 9): the owner's numbers, never code's. A
 * number not typed sends nothing. Pure.
 */

/** Nothing typed yet: off. */
export const NO_SETTINGS: EverydaySettings = { enabled: false, beforePurchase: null, perWeek: null };

/** The window of `perWeek`, in days. */
export const WEEK_DAYS = 7;

export function sendingOf(settings: EverydaySettings): EverydaySending {
  if (!settings.enabled) return 'off';
  return settings.beforePurchase === null || settings.perWeek === null ? 'incomplete' : 'on';
}

/** What this fan already received of her folder. */
export interface EverydayReceived {
  readonly inAll: number;
  readonly lastWeek: number;
}

/** Whether one more may leave to this fan: before his first purchase a number in all, then a number a week. */
export function mayReceive(
  settings: EverydaySettings,
  received: EverydayReceived,
  hasBought: boolean,
): boolean {
  if (sendingOf(settings) !== 'on') return false;
  return hasBought
    ? received.lastWeek < (settings.perWeek ?? 0)
    : received.inAll < (settings.beforePurchase ?? 0);
}
