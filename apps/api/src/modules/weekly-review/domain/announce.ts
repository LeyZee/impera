import type { PushMessage } from '@impera/contracts';

/**
 * The Monday notice that his week is ready (ADR 0194 § 1, item 2): its title alone, never a figure, a name or an
 * extract (Sécurité, 11/12), opening the Dashboard where the card « Ta semaine est prête » leads to the week.
 */
export const WEEK_READY_MESSAGE: PushMessage = {
  title: 'Ta semaine est prête',
  url: '/',
  tag: 'weekly-review',
};

/** Once per week, even replayed: the notifications module asks each account once per key. */
export const weekReadyKey = (monday: string): string => `weekly_review:${monday}`;
