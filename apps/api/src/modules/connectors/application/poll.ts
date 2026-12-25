import {
  CONNECTOR_FORMAT_DRIFT_CODE,
  type ConversationSnapshot,
  type JobPayload,
  type SessionState,
} from '@impera/contracts';

import {
  ConnectorError,
  isShapeChanged,
  type PlatformConnector,
  type UnreadableConversation,
} from '../domain/platform-connector';
import type {
  AccountStore,
  Clock,
  ConnectorAccount,
  EventMeta,
  FanListStore,
  FanNoteStore,
  FanSeniorityStore,
  HandOffUnreadable,
  IngestMessage,
  JobLogger,
} from '../domain/ports';
import { readCameBack, type ReadHealth } from '../domain/read-health';
import { CATCH_UP_AFTER_HOURS, isPaused, POLL_OVERLAP_SECONDS } from '../domain/rhythm';
import { seniorityReading } from '../domain/seniority';

import { recordConnectorFailure } from './failures';
import { keepNotes } from './fan-notes';
import { ingestConversation } from './ingest-conversation';
import type { ConnectorResolver } from './resolver';

/** On the very first poll, how far back to read: recent fans get an answer, an old history is not replayed. */
const FIRST_POLL_LOOKBACK_HOURS = 24;

const POLLABLE: readonly SessionState[] = ['valid', 'warning'];

/** Her profile's bio is read again at most this often (ADR 0154 § 1): the pace of her automations' read. */
export const PROFILE_BIO_EVERY_MINUTES = 15;
/** What is kept of a bio: a profile text, never a page (the agent reads less still). */
const PROFILE_BIO_KEPT_MAX = 4_000;
/** How many of her openers are kept: a bound on what is stored, well above what the platform offers. */
const OPENERS_KEPT_MAX = 20;

/**
 * Her bio, read again when the last read is older than `PROFILE_BIO_EVERY_MINUTES` (ADR 0154 § 1-2). Read only. A read
 * that fails keeps the last bio and never stops the poll; an expired session stops it, as anywhere else.
 */
async function refreshProfileBio(
  connector: PlatformConnector,
  deps: Pick<AccountJobDeps, 'accounts'>,
  account: ConnectorAccount,
  now: Date,
  logger: JobLogger,
): Promise<void> {
  if (!connector.capabilities.creatorProfile || connector.getCreatorProfile === undefined) return;
  const last = account.profileBioReadAt ?? null;
  if (last !== null && now.getTime() - last.getTime() < PROFILE_BIO_EVERY_MINUTES * 60_000) return;
  try {
    const profile = await connector.getCreatorProfile();
    const kept = (text: string): string => text.slice(0, PROFILE_BIO_KEPT_MAX);
    const arrival = profile.arrival && {
      ...profile.arrival,
      welcome: kept(profile.arrival.welcome),
      openers: profile.arrival.openers.slice(0, OPENERS_KEPT_MAX).map(kept),
    };
    await deps.accounts.recordProfile(
      account.creatorId,
      account.id,
      { bio: kept(profile.bio.trim()), ...(arrival === undefined ? {} : { arrival }) },
      now,
    );
  } catch (error) {
    if (error instanceof ConnectorError && error.code === 'session_expired') throw error;
    logger.info({ platformAccountId: account.id }, 'poll: profile bio not read, the last one is kept');
  }
}

/**
 * At most this many reads of a conversation's stats in one poll (Sécurité, relecture de #1117): the first poll of an
 * account lists every conversation of the last day, and one read each would burst the platform. The fans left are read
 * at a later poll that sees them move; meanwhile `conversations` reads its own signals. A technical pace, not a rule of
 * the agency.
 */
export const SENIORITY_READS_PER_POLL = 20;

/**
 * His seniority, read once per fan after his messages were ingested (« fan repris », 03/12/2026): his conversation's
 * start comes with the list, his first subscription with one read of the conversation's stats, never more. A read that
 * fails keeps nothing, and the next poll that sees him move asks again; an expired session stops the poll.
 */
async function readSeniority(
  connector: PlatformConnector,
  store: FanSeniorityStore,
  account: ConnectorAccount,
  snapshot: ConversationSnapshot,
  firstReadAt: Date,
  logger: JobLogger,
  budget: { reads: number },
): Promise<void> {
  const key = {
    creatorId: account.creatorId,
    platformAccountId: account.id,
    platformFanId: snapshot.fanRef.id,
  };
  if (!(await store.seniorityUnread(key))) return;
  let subscribedAt: Date | null = null;
  if (connector.capabilities.fanProfile && connector.getConversationSeniority !== undefined) {
    // The poll's reads spent: nothing is kept, he is read at a later poll (a reading without his subscription would be
    // kept for good).
    if (budget.reads <= 0) return;
    budget.reads -= 1;
    try {
      const read = await connector.getConversationSeniority(snapshot.ref);
      subscribedAt = read.subscribedAt === null ? null : new Date(read.subscribedAt);
    } catch (error) {
      if (error instanceof ConnectorError && error.code === 'session_expired') throw error;
      logger.info(
        { platformAccountId: account.id },
        'poll: seniority not read, asked again at his next move',
      );
      return;
    }
  }
  const startedAt = snapshot.startedAt === undefined ? null : new Date(snapshot.startedAt);
  // The platform says neither: nothing is kept, the signals of `conversations` decide at each answer.
  if (startedAt === null && subscribedAt === null) return;
  await store.recordSeniority(key, seniorityReading({ startedAt, subscribedAt, firstReadAt }));
}

/** Her lists are read again at most this often (ADR 0209): who the agent answers follows them. */
export const FAN_LISTS_EVERY_MINUTES = 60;

/**
 * Her lists of fans, read again when old or asked for (ADR 0209), after his messages: a long list never delays an
 * answer. Read only. A read that fails keeps the last lists and never stops the poll; an expired session stops it.
 */
async function refreshFanLists(
  connector: PlatformConnector,
  store: FanListStore,
  account: ConnectorAccount,
  now: Date,
  logger: JobLogger,
): Promise<void> {
  if (!connector.capabilities.fanLists || connector.listFanLists === undefined) return;
  if (!(await store.fanListsDue(account, new Date(now.getTime() - FAN_LISTS_EVERY_MINUTES * 60_000)))) return;
  try {
    const lists = await connector.listFanLists();
    if (!(await store.recordFanLists(account, lists, now)))
      logger.warn(
        { platformAccountId: account.id },
        'poll: lists of fans not believed (none any more, or no known fan in them), the last ones are kept',
      );
  } catch (error) {
    if (error instanceof ConnectorError && error.code === 'session_expired') throw error;
    logger.warn({ platformAccountId: account.id }, 'poll: lists of fans not read, the last ones are kept');
  }
}

/**
 * Each conversation that no longer reads, with its fan, handed to a human (L09-07): never answered by the agent while
 * it stays so. One without its fan is only counted, the owners told.
 */
async function handOver(
  deps: Pick<AccountJobDeps, 'handOffUnreadable'>,
  account: ConnectorAccount,
  unreadable: readonly UnreadableConversation[],
  correlationId: string,
): Promise<void> {
  if (deps.handOffUnreadable === undefined) return;
  for (const conversation of unreadable) {
    if (conversation.ref === null || conversation.fanRef === null) continue;
    await deps.handOffUnreadable({
      creatorId: account.creatorId,
      platformAccountId: account.id,
      platformConversationId: conversation.ref.id,
      platformFanId: conversation.fanRef.id,
      fanDisplayName: conversation.fanDisplayName,
      correlationId,
    });
  }
}

/** The places of drift remembered per account in this process before the memory starts over (L09-07). */
const TOLD_PLACES_MAX = 200;

/** Stands for the conversations that no longer read among the places told (L09-07). */
const UNREADABLE_PLACE = '(conversation unreadable)';

/**
 * Tells the owners that Reveal changed part of its answers (L09-07), once per account and place in this process: a field
 * found weeks later at another place rings again (Sécurité 06/12), the same one never twice.
 */
async function tellDrift(
  deps: Pick<AccountJobDeps, 'accounts'>,
  account: ConnectorAccount,
  places: readonly string[],
  told: Map<string, Set<string>>,
  meta: EventMeta,
  logger: JobLogger,
): Promise<void> {
  const kept = told.get(account.id) ?? new Set<string>();
  const fresh = places.filter((place) => !kept.has(place));
  if (fresh.length === 0) return;
  // Bounded: past this many places, the memory starts over, so each one rings once more at worst.
  const known = kept.size + fresh.length > TOLD_PLACES_MAX ? new Set<string>() : kept;
  for (const place of fresh) known.add(place);
  told.set(account.id, known);
  logger.warn(
    { platformAccountId: account.id, places: fresh },
    'poll: part of the answers changed shape, the read goes on',
  );
  await deps.accounts.publish(
    account.creatorId,
    {
      type: 'error',
      payload: {
        code: CONNECTOR_FORMAT_DRIFT_CODE,
        jobName: 'poll_format',
        retryable: false,
        platformAccountId: account.id,
      },
    },
    meta,
  );
}

export interface AccountJobDeps {
  readonly accounts: AccountStore;
  readonly resolver: ConnectorResolver;
  readonly ingest: IngestMessage;
  readonly clock: Clock;
  /** Tells the owners whether the AI still reads (décision du 27/11/2026); absent in a test that does not watch it. */
  readonly readHealth?: ReadHealth;
  /** Each fan's seniority, read once (« fan repris »); absent, never read. */
  readonly seniority?: FanSeniorityStore;
  /** Her lists of fans, read once an hour (ADR 0209); absent, never read. */
  readonly fanLists?: FanListStore;
  /** The team's notes about her fans, kept as the lists give them; absent, never kept. */
  readonly fanNotes?: FanNoteStore;
  /** A conversation the platform no longer lets read, held for a human (L09-07); absent, only told. */
  readonly handOffUnreadable?: HandOffUnreadable;
}

/** The account if a job may talk to its platform now; the reason it may not, otherwise. */
export async function loadActiveAccount(
  deps: Pick<AccountJobDeps, 'accounts'>,
  payload: JobPayload<'connector.poll'>,
  now: Date,
): Promise<ConnectorAccount | string> {
  const account = await deps.accounts.get(payload.creatorId, payload.platformAccountId);
  if (account === null) return 'unknown account';
  if (!POLLABLE.includes(account.sessionState)) return `session ${account.sessionState}`;
  if (isPaused(account, now)) return 'breaker open';
  return account;
}

/**
 * `connector.poll` (message-flow.md §1), on the account's serial queue `account:<id>`: one poll per account at a
 * time (ADR 0006). Checks the session, lists the conversations that moved since the last poll (with an overlap),
 * fetches their new messages and ingests them. Connector errors never escape: they feed the breaker.
 */
export function createPollJob(deps: AccountJobDeps) {
  // The places of drift this process already told, by account (a restart or a second worker tells them once more).
  const toldDrift = new Map<string, Set<string>>();
  return async (payload: JobPayload<'connector.poll'>, logger: JobLogger): Promise<void> => {
    const now = deps.clock.now();
    const account = await loadActiveAccount(deps, payload, now);
    if (typeof account === 'string') {
      logger.info({ platformAccountId: payload.platformAccountId, reason: account }, 'poll: skipped');
      return;
    }
    const connector = await deps.resolver.forAccount(account);
    if (connector === null) {
      logger.info({ platformAccountId: account.id, reason: 'no connector' }, 'poll: skipped');
      return;
    }
    const meta = { correlationId: payload.correlationId, at: now };
    try {
      const health = await connector.health();
      if (health === 'expired' || health === 'none') {
        throw new ConnectorError('session_expired', 'Session refusée par la plateforme');
      }
      if (health !== account.sessionState) {
        await deps.accounts.setSessionState(account.creatorId, account.id, health, meta);
      }
      await refreshProfileBio(connector, deps, account, now, logger);
      const since =
        account.lastPollAt === null
          ? new Date(now.getTime() - FIRST_POLL_LOOKBACK_HOURS * 3_600_000)
          : new Date(account.lastPollAt.getTime() - POLL_OVERLAP_SECONDS * 1_000);
      const snapshots = await connector.listConversations({ since });
      let created = 0;
      // Impera's first read of her account: this poll when none went through yet (« fan repris »), kept before anything
      // is ingested, so an answer this poll sets off already reads his messages as older than it (relecture Bilan).
      const firstReadAt = account.firstPollAt ?? now;
      if ((account.firstPollAt ?? null) === null)
        await deps.accounts.recordFirstRead(account.creatorId, account.id, firstReadAt);
      const seniorityBudget = { reads: SENIORITY_READS_PER_POLL };
      const unreadable: UnreadableConversation[] = [];
      for (const snapshot of snapshots) {
        try {
          created += await ingestConversation(connector, deps.ingest, account, snapshot, {
            since,
            correlationId: payload.correlationId,
            // The same rule at the first poll as after it (P2-02): the last day is read once, a message older than six
            // hours is stored and not answered, a fresh one, written just before the first « Sync », is.
            catchUp: new Date(now.getTime() - CATCH_UP_AFTER_HOURS * 3_600_000),
          });
        } catch (error) {
          // His messages no longer fit (L09-07): nothing of them is read, his conversation goes to a human, the others
          // are read.
          if (!isShapeChanged(error)) throw error;
          unreadable.push({
            ref: snapshot.ref,
            fanRef: snapshot.fanRef,
            fanDisplayName: snapshot.fanDisplayName,
          });
          continue;
        }
        if (deps.seniority !== undefined)
          await readSeniority(
            connector,
            deps.seniority,
            account,
            snapshot,
            firstReadAt,
            logger,
            seniorityBudget,
          );
      }
      await keepNotes(deps.fanNotes, account, snapshots);
      const issues = connector.takeReadIssues?.() ?? { unknownFields: [], unreadable: [] };
      const allUnreadable = [...issues.unreadable, ...unreadable];
      // Most conversations unreadable: the shape of the read itself changed, the breaker stops it (L09-07), with no
      // handing over one by one: nothing is read, nothing answered, and each would stay held after the fix (Sécurité).
      if (allUnreadable.length * 2 > snapshots.length + issues.unreadable.length) {
        throw new ConnectorError('fatal', 'shape_changed: most conversations unreadable');
      }
      await handOver(deps, account, allUnreadable, payload.correlationId);
      const places = [...issues.unknownFields, ...(allUnreadable.length > 0 ? [UNREADABLE_PLACE] : [])];
      await tellDrift(deps, account, places, toldDrift, meta, logger);
      if (deps.fanLists !== undefined) await refreshFanLists(connector, deps.fanLists, account, now, logger);
      await deps.accounts.recordPoll(account.creatorId, account.id, now);
      logger.info({ platformAccountId: account.id, conversations: snapshots.length, created }, 'poll: done');
    } catch (error) {
      await recordConnectorFailure(deps.accounts, account, error, {
        meta,
        logger,
        jobName: 'poll',
        ...(deps.readHealth === undefined ? {} : { readHealth: deps.readHealth }),
      });
      return;
    }
    // The read is told back after a stop only: the regular rhythm never asks the outbox.
    if (deps.readHealth !== undefined && readCameBack(account, now)) {
      await deps
        .readHealth(account.platform, { state: 'back' }, payload.correlationId)
        .catch((err: unknown) => {
          logger.warn({ platformAccountId: account.id, err }, 'poll: read back not told');
        });
    }
  };
}
