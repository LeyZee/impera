import type { KeyLinkedAccount } from '../domain/key-reading';
import type { Clock, JobLogger } from '../domain/ports';
import type { PlatformSubscriber, PlatformSubscribersPort, SubscriberStore } from '../domain/subscribers';

/** A bound on one reading, far above an account's subscribers: past it the platform's pages do not end. */
const PAGES_MAX = 500;

/**
 * `connector.read_subscribers`, each hour (ADR 0214): who is subscribed to each linked account, read whole with the
 * agency key. A list cut short is never kept as the whole one. A platform that asks to slow down is left alone until the
 * next hour: the fans' messages are read with the same key.
 */
export function createReadSubscribersJob<A extends Pick<KeyLinkedAccount, 'id' | 'creatorId'>>(deps: {
  readonly accounts: () => Promise<readonly A[]>;
  readonly subscribersAt: (account: A) => Promise<PlatformSubscribersPort | null>;
  readonly store: SubscriberStore;
  readonly clock: Clock;
}) {
  /** Whether the platform still takes requests. */
  async function readOne(account: A, logger: JobLogger): Promise<boolean> {
    const platform = await deps.subscribersAt(account);
    if (platform === null) return true;
    const at = deps.clock.now();
    const all: PlatformSubscriber[] = [];
    let after: string | null = null;
    for (let page = 0; page < PAGES_MAX; page += 1) {
      const read: Awaited<ReturnType<PlatformSubscribersPort['page']>> = await platform.page(after);
      if (!read.ok) {
        // The kind and the place, never a value of the answer.
        logger.warn({ platformAccountId: account.id, page, ...read.failure }, 'subscribers: not read whole');
        await deps.store.missed(account, at);
        return read.failure.kind !== 'rate_limited';
      }
      all.push(...read.value.subscribers);
      after = read.value.next;
      if (after === null) {
        await deps.store.keep(account, all, at);
        logger.info({ platformAccountId: account.id, subscribers: all.length }, 'subscribers: read');
        return true;
      }
    }
    logger.warn({ platformAccountId: account.id }, 'subscribers: pages without end');
    await deps.store.missed(account, at);
    return true;
  }

  return async (logger: JobLogger): Promise<void> => {
    for (const account of await deps.accounts()) if (!(await readOne(account, logger))) return;
  };
}
