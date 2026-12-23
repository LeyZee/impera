import { MORNING_BRIEF_DEFAULT_HOUR, type MorningBriefSettings } from '@impera/contracts';

import { shiftDay } from './clock';

/** No row: off, as every account starts (ADR 0202 § 1). */
export const MORNING_BRIEF_OFF: MorningBriefSettings = {
  enabled: false,
  hour: MORNING_BRIEF_DEFAULT_HOUR,
  silentFromDays: null,
};

/** An account's row: what it set, and the day of the last brief it closed. */
export interface MorningBriefAccount {
  readonly settings: MorningBriefSettings;
  readonly seenDay: string | null;
}

/** Whether the brief on the day before `today` waits for its reader: on, its hour come, not closed yet. */
export function isReady(account: MorningBriefAccount, today: string, hour: number): boolean {
  const { settings, seenDay } = account;
  return settings.enabled && hour >= settings.hour && (seenDay === null || seenDay < shiftDay(today, -1));
}

/**
 * How many hours after his hour the notice still leaves: enough to catch up a run a restart missed, never an evening
 * ring because he turned the brief on after its hour.
 */
const RING_WITHIN_HOURS = 3;

export const isRinging = (account: MorningBriefAccount, today: string, hour: number): boolean =>
  isReady(account, today, hour) && hour < account.settings.hour + RING_WITHIN_HOURS;
