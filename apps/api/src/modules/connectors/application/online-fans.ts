import type { KeyLinkedAccount } from '../domain/key-reading';
import type { Clock, JobLogger, OnlineCountStore } from '../domain/ports';
import type { SalesFeedResult } from '../domain/sales-feed';

const QUARTER_MS = 15 * 60_000;

/**
 * `connector.count_online_fans`, each quarter of an hour (« Ses fans en ligne », 26/12/2026): how many fans of each
 * linked account are online, by the agency key. A reading that fails writes nothing, so that it is never taken for an
 * empty hour; a refused key is written as such, for the page to say why the count stopped.
 */
export function createCountOnlineFansJob(deps: {
  readonly accounts: () => Promise<readonly KeyLinkedAccount[]>;
  /** `null` without a key, or where the key does not say. */
  readonly countOf: (account: KeyLinkedAccount) => Promise<SalesFeedResult<number> | null>;
  readonly store: OnlineCountStore;
  readonly clock: Clock;
}) {
  return async (logger: JobLogger): Promise<void> => {
    for (const account of await deps.accounts()) {
      // The moment of the call: accounts read late in the run are not dated from its start.
      const quarter = new Date(Math.floor(deps.clock.now().getTime() / QUARTER_MS) * QUARTER_MS);
      const read = await deps.countOf(account);
      if (read === null) continue;
      const key = { creatorId: account.creatorId, platformAccountId: account.id };
      if (read.ok) {
        await deps.store.keepOnlineCount(key, quarter, read.value);
        continue;
      }
      // The kind and the place, never a value of the answer.
      logger.warn({ platformAccountId: account.id, ...read.failure }, 'online fans: not counted');
      if (read.failure.kind === 'refused') await deps.store.keepOnlineCount(key, quarter, null);
      // The key's quota is shared by every account: what is left waits for the next quarter.
      if (read.failure.kind === 'rate_limited') return;
    }
  };
}
