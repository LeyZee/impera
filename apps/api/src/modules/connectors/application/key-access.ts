import {
  err,
  ok,
  type Platform,
  type Result,
  type SalesFeedKeyRights,
  type SendingKeyRefusalKind,
  type SendingKeyView,
} from '@impera/contracts';

import {
  NEEDED_RIGHTS,
  rightsDue,
  sendingBlock,
  sendingKeyFault,
  sendsUntil,
  type KeyRights,
  type SendingKeyStore,
} from '../domain/key-rights';
import type { Clock, JobLogger } from '../domain/ports';
import {
  errorKindOf,
  type KeyActor,
  type SalesFeedFactory,
  type SalesFeedKeyStore,
  type SalesFeedRegistry,
  type SalesFeedResult,
  type SalesLedger,
} from '../domain/sales-feed';

import type { SendingKey } from './send-by-key';

/** What the agency's two keys may do, and which of them writes (ADR 0213 §§ 8, 23 and 24). */
export interface KeyAccess {
  /** The `connector.read_key_rights` job, hourly: each key once a day, again each hour until it went through. */
  readDue(logger: JobLogger): Promise<void>;
  /** A key was pasted or removed: both are read again now, and the accounts told. */
  refresh(platform: Platform): Promise<void>;
  /** What the reading key may do of what Impera needs; `null` when the platform could not say. */
  rightsOf(platform: Platform): Promise<SalesFeedKeyRights | null>;
  /** `null` while sending with the key is off on this server. */
  sendingView(platform: Platform): Promise<SendingKeyView | null>;
  connect(
    platform: Platform,
    key: string,
    by: KeyActor,
  ): Promise<Result<SendingKeyView, SendingKeyRefusalKind>>;
  disconnect(platform: Platform, by: KeyActor): Promise<SendingKeyView>;
  /** The key that writes to the fans of this model, `null` at the least doubt: asked again before each send. */
  writerFor(account: {
    readonly platform: Platform;
    readonly platformModelId: string;
  }): Promise<SendingKey | null>;
}

export function createKeyAccess(deps: {
  readonly registry: SalesFeedRegistry;
  readonly readingKeys: Pick<SalesFeedKeyStore, 'find' | 'markRights'> | null;
  readonly sendingKeys: SendingKeyStore | null;
  readonly ledger: Pick<SalesLedger, 'modelLinks' | 'accounts'>;
  /** Tells every account of the platform until when the sending key writes for it; the others are cleared. */
  readonly markAccounts: (
    platform: Platform,
    accountIds: readonly string[],
    until: Date | null,
  ) => Promise<void>;
  /** `REVEAL_KEY_SENDS`. */
  readonly sends: boolean;
  readonly clock: Clock;
}): KeyAccess {
  const { registry, readingKeys, sendingKeys, clock } = deps;

  const ask = async (factory: SalesFeedFactory, key: string): Promise<SalesFeedResult<KeyRights> | null> =>
    (await factory.rights?.(key)) ?? null;

  /** The two keys of the platform as kept. */
  async function keysOf(platform: Platform) {
    const [reading, sending] = await Promise.all([
      readingKeys?.find(platform) ?? null,
      sendingKeys?.find(platform) ?? null,
    ]);
    return { reading, sending };
  }

  async function block(platform: Platform) {
    const { reading, sending } = await keysOf(platform);
    if (sending === null) return { reading, sending, why: null };
    const why = sending.key === null ? 'unread' : sendingBlock(sending, reading?.access ?? null, clock.now());
    return { reading, sending, why };
  }

  async function tellAccounts(platform: Platform): Promise<void> {
    const { reading, sending, why } = await block(platform);
    const until =
      !deps.sends || sending === null || reading === null || why !== null
        ? null
        : sendsUntil(sending, reading.access);
    const held = new Set(sending?.rights?.platformModelIds ?? []);
    const links = until === null ? [] : [...(await deps.ledger.modelLinks(platform))];
    await deps.markAccounts(
      platform,
      links.flatMap(([modelId, link]) => (held.has(modelId) ? [link.platformAccountId] : [])),
      until,
    );
  }

  /** Reads the rights of the keys `due` picks; the kinds of what the platform could not say. */
  async function readRights(platform: Platform, all: boolean): Promise<readonly string[]> {
    const factory = registry[platform];
    if (factory?.rights === undefined) return [];
    const failures: string[] = [];
    const { reading, sending } = await keysOf(platform);
    const read = async (key: string, mark: (rights: KeyRights | null, at: Date) => Promise<void>) => {
      const answer = await ask(factory, key);
      if (answer === null) return;
      if (!answer.ok) failures.push(errorKindOf(answer.failure));
      await mark(answer.ok ? answer.value : null, clock.now());
    };
    if (reading?.key != null && (all || rightsDue(reading.access, clock.now())))
      await read(reading.key, async (rights, at) => readingKeys?.markRights(reading, rights, at));
    if (sending?.key != null && (all || rightsDue(sending, clock.now())))
      await read(sending.key, async (rights, at) =>
        sendingKeys?.markRights(platform, sending.savedAt, rights, at),
      );
    await tellAccounts(platform);
    return failures;
  }

  async function sendingView(platform: Platform): Promise<SendingKeyView | null> {
    if (!deps.sends) return null;
    const { sending, why } = await block(platform);
    if (sending === null) return { state: 'none' };
    return why === null ? { state: 'ready' } : { state: 'blocked', why };
  }

  const platforms = (): Platform[] =>
    Object.keys(registry).filter((name): name is Platform => name in registry);

  return {
    async readDue(logger) {
      for (const platform of platforms())
        for (const errorKind of await readRights(platform, false))
          // The kind only: never the key, nor what it opens.
          logger.warn({ platform, errorKind }, 'key rights: not read, nothing leaves with the key');
    },

    async refresh(platform) {
      await readRights(platform, true);
    },

    async rightsOf(platform) {
      const kept = await readingKeys?.find(platform);
      if (kept?.access.rights == null || kept.access.readAt === null) return null;
      const { rights, platformModelIds } = kept.access.rights;
      const [links, accounts] = await Promise.all([
        deps.ledger.modelLinks(platform),
        deps.ledger.accounts(platform),
      ]);
      const missing = [...links].flatMap(([modelId, link]) => {
        if (platformModelIds.includes(modelId)) return [];
        const account = accounts.find((one) => one.platformAccountId === link.platformAccountId);
        return account === undefined
          ? []
          : [{ displayName: account.creatorDisplayName, handle: account.handle }];
      });
      return {
        readAt: kept.access.readAt.toISOString(),
        needed: NEEDED_RIGHTS.map((right) => ({ right, open: rights.includes(right) })),
        missingModels: missing,
      };
    },

    sendingView,

    async connect(platform, key, by) {
      const factory = registry[platform];
      if (!deps.sends || sendingKeys === null || factory?.rights === undefined) return err('missing_access');
      if (!factory.isPlausibleKey(key)) return err('malformed');
      if ((await readingKeys?.find(platform))?.key === key) return err('same_key');
      const answer = await factory.rights(key);
      // Nothing is kept, and a key already there stays as it was.
      if (!answer.ok) return err(errorKindOf(answer.failure));
      const fault = sendingKeyFault(answer.value);
      if (fault !== null) return err(fault);
      await sendingKeys.save(platform, key, answer.value, clock.now(), by);
      await readRights(platform, false);
      return ok((await sendingView(platform)) ?? { state: 'none' });
    },

    async disconnect(platform, by) {
      await sendingKeys?.remove(platform, by);
      await tellAccounts(platform);
      return { state: 'none' };
    },

    async writerFor({ platform, platformModelId }) {
      if (!deps.sends) return null;
      const { messages, messageReads } = registry[platform] ?? {};
      const { reading, sending, why } = await block(platform);
      if (messages === undefined || messageReads === undefined) return null;
      if (sending?.key == null || reading?.key == null || why !== null) return null;
      if (reading.state !== 'connected') return null;
      if (sending.rights?.platformModelIds.includes(platformModelId) !== true) return null;
      return {
        sender: messages(sending.key),
        reads: messageReads(reading.key),
        since: sending.savedAt,
      };
    },
  };
}
