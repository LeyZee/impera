import type { SalesFeedStatus } from '@impera/contracts';

import { frNumber } from './view';

/** Sales the money does not count yet, said on the revenue (audit UX P1, 06/12): what it is and where it is mended. */
export interface Unread {
  readonly text: string;
  readonly tone: 'bad' | 'warn';
}

/**
 * A read stopped (the key refused) first, in red: nothing new comes in. Else the sales of models no creator is linked
 * to, in amber: read, kept aside, counted nowhere until the owner links them (ADR 0050 § 3). Null when all is counted.
 */
export function unreadOf(
  feeds: readonly SalesFeedStatus[],
  nameOf: (platform: SalesFeedStatus['platform']) => string,
): Unread | null {
  const stopped = feeds.find((feed) => feed.state === 'needs_reconnect');
  if (stopped !== undefined)
    return { text: `Les ventes ${nameOf(stopped.platform)} ne remontent plus`, tone: 'bad' };
  const waiting = feeds.reduce((sum, feed) => sum + (feed.state === 'connected' ? feed.quarantined : 0), 0);
  if (waiting === 0) return null;
  return {
    text: waiting > 1 ? `${frNumber(waiting)} ventes pas comptées` : '1 vente pas comptée',
    tone: 'warn',
  };
}
