import {
  calendarDayAt,
  CREATOR_MORNING_DEFAULT_HOUR,
  MORNING_BRIEF_DEFAULT_HOUR,
  type CreatorMorningSettings,
  type MorningBriefSettings,
} from '@impera/contracts';

import { hourOn, shiftDay } from './clock';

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

/** No row: on, as every creator's starts (Charles, 24/12/2026): she turns it off or moves its hour herself. */
export const CREATOR_MORNING_ON: CreatorMorningSettings = {
  enabled: true,
  hour: CREATOR_MORNING_DEFAULT_HOUR,
};

/** A creator's row, with her zone: her hour is her own, whatever zone the sales are counted in. */
export interface CreatorMorningAccount {
  readonly settings: CreatorMorningSettings;
  readonly seenDay: string | null;
  readonly timeZone: string;
}

/** Whether her card waits: her hour come, not closed yet. Turned off, it waits all the same: only the ring is off. */
export const isCreatorReady = (account: CreatorMorningAccount, today: string, hour: number): boolean =>
  hour >= account.settings.hour && (account.seenDay === null || account.seenDay < shiftDay(today, -1));

export type CreatorRing = 'no' | 'yes' | 'last';

/** Whether her notice may leave at this run, and whether it is the last one that may: a late reading waits until then. */
export function creatorRing(account: CreatorMorningAccount, today: string, hour: number): CreatorRing {
  const { enabled, hour: hers } = account.settings;
  // Past midnight nothing is caught up: a morning set late in the evening has the hours left to its day.
  const end = Math.min(hers + RING_WITHIN_HOURS, 24);
  if (!enabled || !isCreatorReady(account, today, hour) || hour >= end) return 'no';
  return hour === end - 1 ? 'last' : 'yes';
}

/** Less than this ahead, « Jusqu'à demain » would pause nothing. */
const NEXT_AT_LEAST_MS = 4 * 3_600_000;

/** When her next morning comes, for a pause « jusqu'à demain ». */
export function nextMorningAt(account: CreatorMorningAccount, now: Date): Date {
  const today = calendarDayAt(now, account.timeZone);
  const next = hourOn(today, account.settings.hour, account.timeZone);
  return next.getTime() - now.getTime() >= NEXT_AT_LEAST_MS
    ? next
    : hourOn(shiftDay(today, 1), account.settings.hour, account.timeZone);
}
