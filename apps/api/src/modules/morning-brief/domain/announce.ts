import type { PushMessage } from '@impera/contracts';

/**
 * The morning notice (ADR 0202 § 1): its title alone, never a figure, a name or an extract, opening the Dashboard
 * where the card is.
 */
export const MORNING_BRIEF_MESSAGE: PushMessage = {
  title: 'Ton point du matin est prêt',
  url: '/',
  tag: 'morning-brief',
};

/** Once per morning, even replayed: the notifications module asks each account once per key. */
export const morningBriefKey = (today: string): string => `morning_brief:${today}`;
